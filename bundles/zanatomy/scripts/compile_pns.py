import os
import sys
import json
import math
import re
from datetime import datetime, timezone

# Ensure local modules can be loaded
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
BUNDLE_DIR = os.path.abspath(os.path.join(CURRENT_DIR, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE_DIR, "..", ".."))
for p in (ROOT_DIR, CURRENT_DIR):
    if p not in sys.path:
        sys.path.insert(0, p)

from dotenv import load_dotenv
for env_candidate in (
    os.path.join(BUNDLE_DIR, ".env"),
    os.path.join(ROOT_DIR, ".env"),
):
    if os.path.exists(env_candidate):
        load_dotenv(env_candidate)
        break

from pipeline import ui
from rich.table import Table
from modules.neuro_modalities import classify_nerve_modality, get_modality_metadata, get_neurochemistry
from modules.runners.skeleton_runner import run_mesh_skeletonization

NERVOUS_SYSTEM_PATH = os.path.join(ROOT_DIR, "extensions", "datasets", "zanatomy", "data", "anatomy", "nervous_system_and_sense_organs.json")
OUTPUT_BUNDLES_PATH = os.path.join(ROOT_DIR, "public", "data", "connectome", "body_nerve_bundles.json")
SKELETON_CACHE_PATH = os.path.join(ROOT_DIR, ".temp", "nerve_mesh_skeletons.json")
QUALITY_LOG_PATH = os.path.join(ROOT_DIR, ".temp", "pns_compilation_quality.log")
LOG_DIR = os.path.join(ROOT_DIR, ".temp")

BLENDER_EXECUTABLE = os.getenv("BLENDER_EXECUTABLE_PATH")
SOURCE_BLEND = os.getenv("SOURCE_BLEND_FILE")

# 100% True Anatomical Spinal Canal Central Lumen Profile
# Measured directly from 18,140 vertices of 'Spinal dura' & 'Cauda equina' in Z-Anatomy.
# Accurately captures cervical lordosis, thoracic kyphosis (peak Z=-0.073m), 
# lumbar lordosis (peak Z=-0.024m), and sacral curvature (Z=-0.086m).
SPINAL_CANAL_PROFILE = [
    (1.558, -0.0200),
    (1.540, -0.0292),
    (1.520, -0.0236),
    (1.500, -0.0202),
    (1.480, -0.0213),
    (1.460, -0.0274),
    (1.440, -0.0359),
    (1.420, -0.0449),
    (1.400, -0.0532),
    (1.380, -0.0628),
    (1.360, -0.0680),
    (1.340, -0.0700),
    (1.320, -0.0713),
    (1.300, -0.0729),
    (1.280, -0.0720),
    (1.260, -0.0699),
    (1.240, -0.0660),
    (1.220, -0.0636),
    (1.200, -0.0595),
    (1.180, -0.0536),
    (1.160, -0.0486),
    (1.140, -0.0403),
    (1.120, -0.0343),
    (1.100, -0.0298),
    (1.080, -0.0262),
    (1.060, -0.0243),
    (1.040, -0.0214),
    (1.020, -0.0240),
    (1.000, -0.0257),
    (0.980, -0.0263),
    (0.960, -0.0469),
    (0.940, -0.0554),
    (0.920, -0.0739),
    (0.900, -0.0815),
    (0.880, -0.0863),
    (0.850, -0.0900)
]
SPINAL_CANAL_PROFILE.sort(key=lambda p: p[0])

def get_spinal_canal_point(y):
    clamped_y = max(SPINAL_CANAL_PROFILE[0][0], min(y, SPINAL_CANAL_PROFILE[-1][0]))
    for i in range(len(SPINAL_CANAL_PROFILE) - 1):
        y0, z0 = SPINAL_CANAL_PROFILE[i]
        y1, z1 = SPINAL_CANAL_PROFILE[i+1]
        if y0 <= clamped_y <= y1:
            t = (clamped_y - y0) / (y1 - y0)
            z = z0 + (z1 - z0) * t
            return [0.0, round(clamped_y, 5), round(z, 5)]
    return [0.0, round(clamped_y, 5), round(SPINAL_CANAL_PROFILE[-1][1], 5)]

# Brain sensory and motor cortex anchors
BRAIN_MOTOR_LEFT = [0.03578, 1.66794, -0.00564]
BRAIN_MOTOR_RIGHT = [-0.03578, 1.66794, -0.00564]
BRAIN_SENSORY_LEFT = [0.03650, 1.65800, -0.01800]
BRAIN_SENSORY_RIGHT = [-0.03650, 1.65800, -0.01800]
BRAINSTEM_DECUSSATION = [0.00000, 1.55800, -0.02000]

def is_valid_point(pt):
    if not pt or len(pt) < 3:
        return False
    return pt[1] > 0.005 and not (pt[0] == 0.0 and pt[1] == 0.0 and pt[2] == 0.0)

def get_anatomical_nerve_root_level(category, chain_names):
    cn = chain_names.lower()
    if category == "brachial_upper_limb":
        # Segmental cervical roots: C5 (1.504m), C6 (1.485m), C7 (1.470m), C8 (1.455m), T1 (1.435m)
        if any(k in cn for k in ["dorsal scapular", "suprascapular", "subclavius", "superior trunk"]):
            return 1.504 # C5
        elif any(k in cn for k in ["axillary", "musculocutaneous", "lateral pectoral"]):
            return 1.485 # C6
        elif any(k in cn for k in ["radial", "middle trunk", "thoracodorsal", "subscapular"]):
            return 1.470 # C7
        elif any(k in cn for k in ["median", "anterior interosseous"]):
            return 1.455 # C7/C8
        elif any(k in cn for k in ["ulnar", "medial pectoral", "medial brachial", "medial antebrachial", "inferior trunk"]):
            return 1.435 # C8/T1
        else:
            return 1.465
    elif category == "lumbosacral_lower_limb":
        # Segmental lumbosacral roots: L1 (1.12m), L2 (1.08m), L3 (1.02m), L4 (0.98m), L5 (0.95m), S1-S3 (0.87-0.91m), S4 (0.84m)
        if any(k in cn for k in ["iliohypogastric", "ilioinguinal", "ilio-inguinal"]):
            return 1.120 # L1
        elif any(k in cn for k in ["genitofemoral"]):
            return 1.080 # L1/L2
        elif any(k in cn for k in ["lateral femoral cutaneous"]):
            return 1.020 # L2/L3
        elif any(k in cn for k in ["femoral", "saphenous", "anterior cutaneous branches of femoral"]):
            return 0.980 # L2-L4
        elif any(k in cn for k in ["obturator"]):
            return 0.950 # L2-L4
        elif any(k in cn for k in ["superior gluteal", "inferior gluteal", "piriformis"]):
            return 0.930 # L4-S1
        elif any(k in cn for k in ["sciatic", "fibular", "peroneal", "tibial", "sural", "plantar"]):
            return 0.895 # L4-S3
        elif any(k in cn for k in ["posterior femoral cutaneous", "quadratus femoris"]):
            return 0.865 # S1-S3
        elif any(k in cn for k in ["pudendal", "clunial", "coccygeal"]):
            return 0.840 # S2-S4
        else:
            return 0.910
    return 1.360

def extract_nerve_chains(node, parent_chain=None, all_chains=None):
    if all_chains is None:
        all_chains = []
    if parent_chain is None:
        parent_chain = []

    node_id = node.get("id", "")
    node_name = node.get("name", node_id)
    center = node.get("center")
    node_type = node.get("type", "")

    current_chain = list(parent_chain)
    
    # CRITICAL: Only accumulate genuine physical meshes, NEVER abstract grouping folders/collections
    # whose bounding centers average left+right to midline X=0.0!
    if node_type == "mesh" and is_valid_point(center):
        current_chain.append({
            "id": node_id,
            "name": node_name,
            "center": center,
            "radius": node.get("radius", 0.02)
        })

    children = node.get("children", [])
    if not children:
        # Terminal leaf! Register chain if at least 1 mesh node exists
        if len(current_chain) >= 1:
            all_chains.append(current_chain)
    else:
        for child in children:
            extract_nerve_chains(child, current_chain, all_chains)

    return all_chains

def extract_true_intercostal_nerves(skeletons_cache):
    """
    Extracts the 11 pairs of anatomical intercostal nerve circuits directly from
    the 11 real 3D splines in 'Intercostal nerves.l' and 'Intercostal nerves.r'
    from the Z-Anatomy 3D model.
    """
    circuits = []
    if not skeletons_cache:
        return circuits

    for hemi, sign in [("left", 1.0), ("right", -1.0)]:
        obj_name = f"Intercostal nerves.{hemi[0]}"
        if obj_name not in skeletons_cache:
            continue

        splines = skeletons_cache[obj_name].get("splines", [])
        clean_hemi = "Left" if hemi == "left" else "Right"
        is_right = (hemi == "right")
        cortex = BRAIN_MOTOR_LEFT if is_right else BRAIN_MOTOR_RIGHT

        # Sort the 11 splines superior-to-inferior (T1 highest Y descending to T11)
        sorted_splines = sorted(splines, key=lambda s: -s[0][1])

        for idx, spline_pts in enumerate(sorted_splines):
            rib_num = idx + 1
            if not spline_pts or len(spline_pts) < 2:
                continue

            # First point of spline is at posterior thoracic spine root
            root_pt = spline_pts[0]
            root_y = root_pt[1]
            canal_pt = get_spinal_canal_point(root_y)

            # Continuous pathway: Motor Cortex -> Decussation -> Thoracic Canal -> Foramen -> Real 3D Rib Spline
            control_points = [
                cortex,
                BRAINSTEM_DECUSSATION
            ]
            step_y = 1.558 - 0.02
            while step_y > root_y + 0.015:
                control_points.append(get_spinal_canal_point(step_y))
                step_y -= 0.02
            control_points.append(canal_pt)
            control_points.append([round(sign * 0.018, 5), round(root_y, 5), round(canal_pt[2], 5)])

            # Connect each real 3D point of this rib
            for pt in spline_pts:
                if math.dist(pt, control_points[-1]) > 0.003:
                    control_points.append(pt)

            # Subdivide any gap > 0.09m between consecutive waypoints for butter-smooth particle animation
            smooth_points = [control_points[0]]
            for p in control_points[1:]:
                prev = smooth_points[-1]
                d = math.dist(prev, p)
                if d > 0.09:
                    steps = int(math.ceil(d / 0.06))
                    for s in range(1, steps):
                        t = s / steps
                        smooth_points.append([
                            round(prev[0] + (p[0] - prev[0]) * t, 5),
                            round(prev[1] + (p[1] - prev[1]) * t, 5),
                            round(prev[2] + (p[2] - prev[2]) * t, 5)
                        ])
                smooth_points.append(p)

            circuit_id = f"pns_intercostal_t{rib_num}_{hemi[0]}"
            circ_name = f"Intercostal nerve T{rib_num} ({clean_hemi})"
            circuits.append({
                "id": circuit_id,
                "name": circ_name,
                "category": "thoracic_intercostal",
                "modality": "mixed",
                "badge": "MIXED",
                "direction": "bidirectional",
                "origin": f"Thoracic Spinal Cord (T{rib_num})",
                "terminal": f"Intercostal Branch T{rib_num} ({clean_hemi})",
                "type": "mixed",
                "hemisphere": hemi,
                "color": "#39FF14",
                "description": f"Thoracic spinal nerve T{rib_num} (100% true 3D model curve) wrapping the {clean_hemi.lower()} costal groove.",
                "control_points": smooth_points,
                "neurochemistry": get_neurochemistry("mixed", "thoracic_intercostal", circ_name)
            })

    return circuits

def main():
    ui.clear_screen()
    ui.print_header("3DNS Full-Body 100% True Mesh Skeletonizer & PNS Compiler")
    ui.print_info("Source dataset:", NERVOUS_SYSTEM_PATH)
    ui.print_info("Output destination:", OUTPUT_BUNDLES_PATH)
    ui.print_divider()

    if not os.path.exists(NERVOUS_SYSTEM_PATH):
        ui.print_fatal("Nervous system hierarchy file not found:", NERVOUS_SYSTEM_PATH)
        sys.exit(1)

    # 1. Check or extract true 3D mesh lumen skeletons from Blender
    skeletons_cache = {}
    should_skeletonize = "--skeletonize" in sys.argv or not os.path.exists(SKELETON_CACHE_PATH)
    if should_skeletonize and BLENDER_EXECUTABLE and SOURCE_BLEND and os.path.exists(BLENDER_EXECUTABLE) and os.path.exists(SOURCE_BLEND):
        ui.print_step("Headless Blender skeletonizer invoked to extract 100% true mesh lumen centerlines...")
        run_mesh_skeletonization(BLENDER_EXECUTABLE, SOURCE_BLEND, SKELETON_CACHE_PATH, LOG_DIR)
    
    if os.path.exists(SKELETON_CACHE_PATH):
        try:
            with open(SKELETON_CACHE_PATH, "r", encoding="utf-8") as sf:
                skeletons_cache = json.load(sf)
            ui.print_step(f"Loaded [info]{len(skeletons_cache)}[/info] true 3D mesh lumen skeletons from cache.")
        except Exception as e:
            ui.print_info(f"Could not read skeleton cache: {e}")

    with open(NERVOUS_SYSTEM_PATH, "r", encoding="utf-8") as f:
        hierarchy = json.load(f)

    ui.print_step("Parsing anatomical nerve arborization tree...")
    
    # 2. Extract all hierarchical branch chains
    raw_chains = extract_nerve_chains(hierarchy)
    ui.print_step(f"Indexed [info]{len(raw_chains)}[/info] pure anatomical mesh chains.")

    # 3. Synthesize continuous anatomical circuits with physiological modalities
    circuits = []
    seen_ids = set()

    with ui.get_progress() as progress:
        task = progress.add_task("Synthesizing true mesh lumen neural highways...", total=len(raw_chains))

        for chain in raw_chains:
            progress.advance(task)
            terminal = chain[-1]
            root = chain[0]
            term_name = terminal["name"]
            root_name = root["name"]

            # Filter out non-nerve clutter and central spinal cord tracts
            chain_names = " ".join(n["name"].lower() for n in chain)
            if any(k in chain_names for k in [
                "fasciculus", "matter of spinal cord", "horn of spinal cord", "central canal"
            ]):
                continue

            if not any(k in chain_names for k in [
                "nerve", "plexus", "trunk", "ramus", "rami", "chorda", 
                "ganglion", "root", "division", "cord"
            ]):
                continue

            # Skip combined intercostal mesh leaves (synthesized precision arcs below)
            if "intercostal" in chain_names:
                continue

            # Determine hemisphere
            term_lower = term_name.lower()
            if ".l" in term_lower or "_l" in term_lower or "(left)" in term_lower:
                is_left = True
                is_right = False
            elif ".r" in term_lower or "_r" in term_lower or "(right)" in term_lower:
                is_left = False
                is_right = True
            else:
                is_left = terminal["center"][0] > 0.005
                is_right = terminal["center"][0] < -0.005
            hemi = "left" if is_left else ("right" if is_right else "midline")

            # Validate that chain nodes have consistent hemisphere
            filtered_chain = []
            for n in chain:
                x_coord = n["center"][0]
                if is_left and x_coord < -0.015:
                    continue
                if is_right and x_coord > 0.015:
                    continue
                filtered_chain.append(n)

            if not filtered_chain:
                continue

            terminal = filtered_chain[-1]
            root = filtered_chain[0]
            term_name = terminal["name"]
            root_name = root["name"]

            # Classify physiological modality (Motor, Sensory, Mixed)
            modality = classify_nerve_modality(term_name, terminal["id"])
            mod_meta = get_modality_metadata(modality)
            color = mod_meta["color"]
            direction = mod_meta["direction"]
            badge = mod_meta["badge"]

            # Determine anatomical category
            root_y_raw = root["center"][1]
            lower_limb_keywords = [
                "femoral", "femoris", "sciatic", "tibial", "fibular", "peroneal",
                "plantar", "sural", "lumbar", "sacral", "pudendal", "gluteal",
                "obturator", "saphenous", "piriformis", "iliohypogastric",
                "ilioinguinal", "ilio-inguinal", "genitofemoral", "clunial",
                "coccygeal", "cutaneous nerve of thigh", "ischiatic"
            ]
            upper_limb_keywords = [
                "brachial", "radial", "median", "ulnar", "axillary",
                "musculocutaneous", "pectoral", "suprascapular", "subscapular",
                "thoracodorsal", "dorsal scapular", "interosseous", "palmar",
                "antebrachial"
            ]
            visceral_keywords = [
                "vagus", "cardiac", "celiac", "splanchnic", "sympathetic", "hypogastric"
            ]

            is_upper = any(re.search(r"\b" + re.escape(k) + r"\b", chain_names) for k in upper_limb_keywords)
            is_lower = any(re.search(r"\b" + re.escape(k) + r"\b", chain_names) for k in lower_limb_keywords)
            is_visc = any(re.search(r"\b" + re.escape(k) + r"\b", chain_names) for k in visceral_keywords)

            if is_upper:
                category = "brachial_upper_limb"
            elif is_lower:
                category = "lumbosacral_lower_limb"
            elif is_visc:
                category = "visceral_autonomic"
            elif root_y_raw < 1.05:
                category = "lumbosacral_lower_limb"
            elif 1.05 <= root_y_raw < 1.48 and any(k in chain_names for k in ["arm", "hand", "forearm", "digit", "finger", "thumb", "wrist"]):
                category = "brachial_upper_limb"
            else:
                category = "cranial_peripheral"

            # Construct continuous 3D control points
            control_points = []

            # 1. Central Nervous System Anchoring
            if category == "brachial_upper_limb":
                if modality == "sensory":
                    cortex_origin = BRAIN_SENSORY_LEFT if is_left else BRAIN_SENSORY_RIGHT
                else:
                    cortex_origin = BRAIN_MOTOR_LEFT if is_right else BRAIN_MOTOR_RIGHT

                control_points.append(cortex_origin)
                control_points.append(BRAINSTEM_DECUSSATION)

                # Segment-specific cervical spine exit level (C5-T1)
                root_y = get_anatomical_nerve_root_level(category, chain_names)
                step_y = 1.558 - 0.02
                while step_y > root_y + 0.015:
                    control_points.append(get_spinal_canal_point(step_y))
                    step_y -= 0.02

                spinal_canal = get_spinal_canal_point(root_y)
                z_canal = spinal_canal[2] - 0.004 if modality == "sensory" else spinal_canal[2] + 0.004
                control_points.append([0.0, root_y, round(z_canal, 5)])

                # Lateral cervical neural foramen exit point
                sign = 1.0 if is_left else -1.0
                foramen_pt = [round(sign * 0.016, 5), root_y, round(z_canal, 5)]
                control_points.append(foramen_pt)

            elif category == "lumbosacral_lower_limb":
                if modality == "sensory":
                    cortex_origin = BRAIN_SENSORY_LEFT if is_left else BRAIN_SENSORY_RIGHT
                else:
                    cortex_origin = BRAIN_MOTOR_LEFT if is_right else BRAIN_MOTOR_RIGHT

                control_points.append(cortex_origin)
                control_points.append(BRAINSTEM_DECUSSATION)

                # Segment-specific lumbosacral spine exit level (L1-S4)
                root_y = get_anatomical_nerve_root_level(category, chain_names)
                step_y = 1.558 - 0.02
                while step_y > root_y + 0.015:
                    control_points.append(get_spinal_canal_point(step_y))
                    step_y -= 0.02

                spinal_canal = get_spinal_canal_point(root_y)
                z_canal = spinal_canal[2] - 0.004 if modality == "sensory" else spinal_canal[2] + 0.004
                control_points.append([0.0, root_y, round(z_canal, 5)])

                # Lateral lumbar neural foramen exit point
                sign = 1.0 if is_left else -1.0
                foramen_pt = [round(sign * 0.016, 5), root_y, round(z_canal, 5)]
                control_points.append(foramen_pt)

            elif category == "visceral_autonomic":
                cortex = [0.04095 if is_left else -0.04095, 1.64345, -0.00986]
                control_points.append(cortex)
                control_points.append([0.00000, 1.55800, -0.02000])
                if root["center"][1] < 1.45:
                    step_y = 1.558 - 0.02
                    target_y = max(0.85, root["center"][1])
                    while step_y > target_y + 0.015:
                        control_points.append(get_spinal_canal_point(step_y))
                        step_y -= 0.02
                    control_points.append(get_spinal_canal_point(target_y))
            else: # cranial_peripheral
                # Direct brainstem cranial nucleus emergence
                brainstem_pt = [0.012 if is_left else -0.012, 1.575, -0.022]
                control_points.append(brainstem_pt)

            # 2. Add each node's true mesh/curve lumen skeleton (or fallback center)
            for node_obj in filtered_chain:
                obj_id = node_obj["id"]
                if skeletons_cache and obj_id in skeletons_cache:
                    skel = skeletons_cache[obj_id]
                    splines = skel.get("splines", [])
                    valid_s = [s for s in splines if len(s) >= 2] if splines else []
                    if valid_s:
                        def s_len(s):
                            return sum(math.dist(s[i], s[i+1]) for i in range(len(s)-1))
                        if control_points:
                            def min_dist_to_tip(s):
                                return min(math.dist(s[0], control_points[-1]), math.dist(s[-1], control_points[-1]))
                            close_s = [s for s in valid_s if min_dist_to_tip(s) < 0.18]
                            skel_pts = list(max(close_s, key=s_len)) if close_s else list(max(valid_s, key=s_len))
                        else:
                            skel_pts = list(max(valid_s, key=s_len))
                    else:
                        skel_pts = list(skel.get("points", []))

                    if control_points and len(skel_pts) >= 2:
                        dist_first = math.dist(skel_pts[0], control_points[-1])
                        dist_last = math.dist(skel_pts[-1], control_points[-1])
                        if dist_last < dist_first:
                            skel_pts.reverse()
                    for pt in skel_pts:
                        if not control_points:
                            control_points.append(pt)
                        else:
                            d = math.dist(pt, control_points[-1])
                            if 0.003 < d < 0.28:
                                control_points.append(pt)
                else:
                    pt = node_obj["center"]
                    if not control_points:
                        control_points.append(pt)
                    else:
                        d = math.dist(pt, control_points[-1])
                        if 0.005 < d < 0.28:
                            control_points.append(pt)

            if len(control_points) < 2:
                continue

            circuit_id = f"pns_{terminal['id'].replace('.', '_').replace(' ', '_').lower()}"
            if circuit_id in seen_ids:
                circuit_id += f"_{len(seen_ids)}"
            seen_ids.add(circuit_id)

            clean_term = term_name.replace(".l", " (Left)").replace(".r", " (Right)")
            clean_root = root_name.replace(".l", " (Left)").replace(".r", " (Right)")

            if len(filtered_chain) == 1:
                if category == "brachial_upper_limb":
                    clean_root = f"Brachial Plexus ({'Left' if is_left else 'Right'})"
                elif category == "lumbosacral_lower_limb":
                    clean_root = f"Lumbosacral Plexus ({'Left' if is_left else 'Right'})"
                elif category == "visceral_autonomic":
                    clean_root = "Vagus / Sympathetic Trunk"
                else:
                    clean_root = "Brainstem Cranial Nucleus"

            # Subdivide any gap > 0.09m between consecutive waypoints for butter-smooth particle animation
            smooth_points = [control_points[0]]
            for p in control_points[1:]:
                prev = smooth_points[-1]
                d = math.dist(prev, p)
                if d > 0.09:
                    steps = int(math.ceil(d / 0.06))
                    for s in range(1, steps):
                        t = s / steps
                        smooth_points.append([
                            round(prev[0] + (p[0] - prev[0]) * t, 5),
                            round(prev[1] + (p[1] - prev[1]) * t, 5),
                            round(prev[2] + (p[2] - prev[2]) * t, 5)
                        ])
                smooth_points.append(p)

            circuits.append({
                "id": circuit_id,
                "name": clean_term,
                "category": category,
                "modality": modality,
                "badge": badge,
                "direction": direction,
                "origin": clean_root,
                "terminal": clean_term,
                "type": modality,
                "hemisphere": hemi,
                "color": color,
                "description": f"Peripheral {modality.upper()} nerve pathway ({badge}) from {clean_root} to {clean_term}.",
                "control_points": smooth_points,
                "neurochemistry": get_neurochemistry(modality, category, clean_term)
            })

    # Add 100% true 3D model intercostal ribcage nerves (levels T1 to T11)
    intercostals = extract_true_intercostal_nerves(skeletons_cache)
    for ic in intercostals:
        if ic["id"] not in seen_ids:
            circuits.append(ic)
            seen_ids.add(ic["id"])

    # Sort circuits by category and name for clean UX
    circuits.sort(key=lambda c: (c["category"], c["name"]))

    # 4. Export JSON
    payload = {
        "metadata": {
            "title": "3DNS Comprehensive Peripheral Nervous System Arborization",
            "version": "4.0 (100% True Mesh Skeletonizer & Modalities)",
            "source": "Z-Anatomy Master Hierarchy & Headless Blender Lumen Skeletons",
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "total_circuits": len(circuits),
            "skeletons_source": "blender_lumen_centroids" if skeletons_cache else "hierarchical_mesh_waypoints",
            "categories": {
                "brachial_upper_limb": sum(1 for c in circuits if c["category"] == "brachial_upper_limb"),
                "lumbosacral_lower_limb": sum(1 for c in circuits if c["category"] == "lumbosacral_lower_limb"),
                "thoracic_intercostal": sum(1 for c in circuits if c["category"] == "thoracic_intercostal"),
                "cranial_peripheral": sum(1 for c in circuits if c["category"] == "cranial_peripheral"),
                "visceral_autonomic": sum(1 for c in circuits if c["category"] == "visceral_autonomic")
            },
            "modalities": {
                "motor": sum(1 for c in circuits if c.get("modality") == "motor"),
                "sensory": sum(1 for c in circuits if c.get("modality") == "sensory"),
                "mixed": sum(1 for c in circuits if c.get("modality") == "mixed")
            }
        },
        "circuits": circuits
    }

    os.makedirs(os.path.dirname(OUTPUT_BUNDLES_PATH), exist_ok=True)
    with open(OUTPUT_BUNDLES_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)

    ui.console.print()
    ui.print_step("Peripheral Nervous System Compilation Report:")

    # Table 1: Categories
    cat_table = Table(show_header=True, header_style="info", border_style="grid")
    cat_table.add_column("Anatomical Category", style="text", width=30)
    cat_table.add_column("Pathways Synthesized", style="primary", width=25)

    for cat_name, count in payload["metadata"]["categories"].items():
        clean_cat = cat_name.replace("_", " ").title()
        cat_table.add_row(clean_cat, f"{count:,} Pathways")

    cat_table.add_row("[bold text]Total Peripheral Arbor[/bold text]", f"[bold primary]{len(circuits):,} Pathways[/bold primary]")
    ui.console.print(cat_table)

    # Table 2: Physiological Modalities
    ui.console.print()
    mod_table = Table(show_header=True, header_style="info", border_style="grid")
    mod_table.add_column("Physiological Modality", style="text", width=30)
    mod_table.add_column("Pathways Classified", style="primary", width=25)
    mod_table.add_column("Visual Depiction", style="text", width=25)

    mod_table.add_row("Motor (Efferent)", f"{payload['metadata']['modalities']['motor']:,} Pathways", "[bold #FFD700]Cyber Gold (↓ Descending)[/bold #FFD700]")
    mod_table.add_row("Sensory (Afferent)", f"{payload['metadata']['modalities']['sensory']:,} Pathways", "[bold #00FFFF]Electric Cyan (↑ Ascending)[/bold #00FFFF]")
    mod_table.add_row("Mixed (Dual Traffic)", f"{payload['metadata']['modalities']['mixed']:,} Pathways", "[bold #39FF14]Matrix Green (⇄ Counter-Flow)[/bold #39FF14]")
    ui.console.print(mod_table)

    # Quality Auditing & Logging
    quality_audits = []
    grade_counts = {"EXCELLENT": 0, "GOOD": 0, "ACCEPTABLE": 0, "WARNING": 0}

    for c in circuits:
        pts = c["control_points"]
        n_pts = len(pts)
        total_len = 0.0
        max_step = 0.0
        for i in range(len(pts) - 1):
            d = math.dist(pts[i], pts[i+1])
            total_len += d
            if d > max_step:
                max_step = d

        if max_step <= 0.08:
            grade = "EXCELLENT"
        elif max_step <= 0.15:
            grade = "GOOD"
        elif max_step <= 0.22:
            grade = "ACCEPTABLE"
        else:
            grade = "WARNING"

        grade_counts[grade] += 1
        quality_audits.append({
            "id": c["id"],
            "name": c["name"],
            "category": c["category"],
            "modality": c.get("modality", "unknown"),
            "num_points": n_pts,
            "total_length": round(total_len, 4),
            "max_step": round(max_step, 4),
            "grade": grade
        })

    # Write quality log file
    os.makedirs(os.path.dirname(QUALITY_LOG_PATH), exist_ok=True)
    with open(QUALITY_LOG_PATH, "w", encoding="utf-8") as qf:
        qf.write("=" * 110 + "\n")
        qf.write("3DNS PNS SKELETON & COMPILATION QUALITY AUDIT REPORT\n")
        qf.write(f"Generated at: {datetime.now(timezone.utc).isoformat()}\n")
        qf.write(f"Total Circuits Evaluated: {len(circuits)}\n")
        qf.write(f"Quality Summary: EXCELLENT={grade_counts['EXCELLENT']} | GOOD={grade_counts['GOOD']} | ACCEPTABLE={grade_counts['ACCEPTABLE']} | WARNING={grade_counts['WARNING']}\n")
        qf.write("=" * 110 + "\n\n")
        qf.write(f"{'GRADE':<12} | {'CIRCUIT ID':<40} | {'NAME':<42} | {'MODALITY':<8} | {'CATEGORY':<24} | {'PTS':<5} | {'LENGTH (m)':<10} | {'MAX STEP (m)':<12}\n")
        qf.write("-" * 160 + "\n")
        for q in quality_audits:
            qf.write(f"[{q['grade']:<10}] | {q['id']:<40} | {q['name']:<42} | {q['modality']:<8} | {q['category']:<24} | {q['num_points']:<5} | {q['total_length']:<10.3f} | {q['max_step']:<12.3f}\n")

    # Table 3: Skeleton Compilation Quality Audit
    ui.console.print()
    qual_table = Table(show_header=True, header_style="info", border_style="grid")
    qual_table.add_column("Compilation Quality Grade", style="text", width=30)
    qual_table.add_column("Circuits Count", style="primary", width=20)
    qual_table.add_column("Max Step In Path", style="text", width=30)

    qual_table.add_row("[bold #39FF14]EXCELLENT[/bold #39FF14]", f"{grade_counts['EXCELLENT']} circuits", "Dense spline (step <= 8 cm)")
    qual_table.add_row("[bold #00FFFF]GOOD[/bold #00FFFF]", f"{grade_counts['GOOD']} circuits", "Smooth spline (step <= 15 cm)")
    qual_table.add_row("[bold #FFD700]ACCEPTABLE[/bold #FFD700]", f"{grade_counts['ACCEPTABLE']} circuits", "Segmented spline (step <= 22 cm)")
    if grade_counts['WARNING'] > 0:
        qual_table.add_row("[bold #FF4444]WARNING[/bold #FF4444]", f"{grade_counts['WARNING']} circuits", "Large air-gap (> 22 cm)")
    ui.console.print(qual_table)
    ui.print_info("Detailed per-object audit log written to:", QUALITY_LOG_PATH)

    ui.print_divider()
    ui.print_step(f"Exported [info]{len(circuits)}[/info] peripheral body nerve splines to:")
    ui.console.print(f"    [primary]{OUTPUT_BUNDLES_PATH}[/primary]")

if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        ui.console.print()
        ui.print_info("Compilation interrupted by user.")
        sys.exit(0)
    except Exception as e:
        ui.print_fatal("PNS compilation failed:", str(e))

