"""
ENIGMA Toolbox normative connectome → a brain graph on structure keys (82 regions: 68 Desikan-Killiany
cortex + 14 subcortical), plus a spectrum of density versions for the cutoff slider.

Why:
    ENIGMA is one source: structural (and functional) connection strengths between brain regions,
    averaged over Human Connectome Project subjects. The region → mesh map lets the app light the
    meshes that show each region. Moved here from .zanatomy_import/connectome.py on 2026-11-17
    (logic unchanged; only paths and the region map's keys changed).

How:
    - Regions map to meshes through inputs/regions.json (hand-made; match = exact / approximate /
      broader / none), via the `structure` key and `side` on anatomy nodes.
    - A region with no mesh gets a fallback center from CANONICAL_MNI_FALLBACK below.
      Caveat: those coordinates are hand-typed, with no source recorded (to replace or cite).
    - Density versions: edges kept above a weight percentile, 0-99 %; "optimal" = cost-efficiency peak.

Sources:
    - .zanatomy_import/sources/enigma/hcp_core/*.csv (ENIGMA Toolbox, MICA-MNI; licence unchecked)
    - public/data/anatomy/*.json (structure keys + sides, from bundles/zanatomy)
    - bundles/enigma/inputs/regions.json

Outputs: public/data/enigma/{graph.json, manifest.json, variants/graph_p*.json}

Usage: printf '\\n' | python bundles/enigma/scripts/build.py   (Enter = default preset: full spectrum)
"""
import os
import sys
import json
import math
import bisect
from datetime import datetime, timezone

# Ensure local modules can be loaded regardless of invocation directory
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.abspath(os.path.join(CURRENT_DIR, "..", "..", ".."))
IMPORT_DIR = os.path.join(ROOT_DIR, ".zanatomy_import")  # shared console UI lives there for now
if IMPORT_DIR not in sys.path:
    sys.path.insert(0, IMPORT_DIR)

try:
    import numpy as np
    HAVE_NUMPY = True
except ImportError:
    HAVE_NUMPY = False

from modules.runners import ui
from modules.runners.theme import UIConfig
from rich.table import Table
from rich.prompt import Prompt

def compute_percentile(values, pct):
    """Calculates percentile with or without NumPy."""
    if not values:
        return 0.0
    if HAVE_NUMPY and isinstance(values, np.ndarray):
        return float(np.percentile(values, pct))
    sorted_v = sorted(values)
    k = (len(sorted_v) - 1) * (pct / 100.0)
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return float(sorted_v[int(k)])
    return float(sorted_v[int(f)] * (c - k) + sorted_v[int(c)] * (k - f))

def find_percolation_threshold(sc_matrix, non_zero_weights, num_nodes=82):
    """
    Finds the exact critical percolation threshold (the weakest edge in the Maximum Spanning Tree)
    using Kruskal's algorithm with Disjoint-Set Union (Union-Find) in O(E log E).
    Above this threshold, the graph shatters into disconnected components.
    """
    edges = []
    for r in range(num_nodes):
        for c in range(r + 1, num_nodes):
            w = float(sc_matrix[r][c])
            if w > 0:
                edges.append((w, r, c))
    
    edges.sort(key=lambda x: x[0], reverse=True)

    parent = list(range(num_nodes))
    rank = [0] * num_nodes

    def find(i):
        path = []
        while parent[i] != i:
            path.append(i)
            i = parent[i]
        for node in path:
            parent[node] = i
        return i

    def union(i, j):
        root_i = find(i)
        root_j = find(j)
        if root_i != root_j:
            if rank[root_i] < rank[root_j]:
                parent[root_i] = root_j
            elif rank[root_i] > rank[root_j]:
                parent[root_j] = root_i
            else:
                parent[root_j] = root_i
                rank[root_i] += 1
            return True
        return False

    components = num_nodes
    bottleneck_weight = 0.0
    bottleneck_edge = (0, 0)
    for w, u, v in edges:
        if union(u, v):
            components -= 1
            bottleneck_weight = w
            bottleneck_edge = (u, v)
            if components == 1:
                break
    
    sorted_w = sorted(non_zero_weights)
    count_below = sum(1 for val in sorted_w if val < bottleneck_weight)
    percolation_pct = round((count_below / len(sorted_w)) * 100, 1) if sorted_w else 0.0
    return percolation_pct, bottleneck_weight, bottleneck_edge

def find_optimal_cost_efficiency(sc_matrix, non_zero_weights, max_pct=85.0, num_nodes=82):
    """
    Finds the threshold that maximizes Global Efficiency - Cost (Density) using coarse-to-fine evaluation.
    Constrained to stay <= percolation threshold so all nodes remain connected.
    """
    test_points = [70.0, 74.0, 77.0, 80.0, 82.0, 84.0]
    test_points = [p for p in test_points if p <= max_pct]
    if not test_points:
        test_points = [max_pct]

    best_pct = test_points[0]
    best_score = -1e9

    for pct in test_points:
        cutoff = compute_percentile(non_zero_weights, pct)
        adj = [[] for _ in range(num_nodes)]
        edge_count = 0
        for r in range(num_nodes):
            for c in range(r + 1, num_nodes):
                if float(sc_matrix[r][c]) >= cutoff:
                    adj[r].append(c)
                    adj[c].append(r)
                    edge_count += 1
        
        total_inv_d = 0.0
        for src in range(num_nodes):
            dist = [-1] * num_nodes
            dist[src] = 0
            queue = [src]
            idx = 0
            while idx < len(queue):
                curr = queue[idx]
                idx += 1
                d = dist[curr]
                for nxt in adj[curr]:
                    if dist[nxt] == -1:
                        dist[nxt] = d + 1
                        total_inv_d += 1.0 / (d + 1)
                        queue.append(nxt)
        
        e_global = total_inv_d / (num_nodes * (num_nodes - 1)) if num_nodes > 1 else 0
        density = edge_count / (num_nodes * (num_nodes - 1) / 2) if num_nodes > 1 else 0
        score = e_global - density
        if score > best_score:
            best_score = score
            best_pct = pct

    # Fine search around best_pct: +/- 1.0%
    fine_candidates = [round(best_pct + delta, 1) for delta in [-1.5, -0.8, 0.0, 0.8, 1.5]]
    fine_candidates = [p for p in fine_candidates if 50.0 <= p <= max_pct]
    
    for pct in fine_candidates:
        cutoff = compute_percentile(non_zero_weights, pct)
        adj = [[] for _ in range(num_nodes)]
        edge_count = 0
        for r in range(num_nodes):
            for c in range(r + 1, num_nodes):
                if float(sc_matrix[r][c]) >= cutoff:
                    adj[r].append(c)
                    adj[c].append(r)
                    edge_count += 1
        total_inv_d = 0.0
        for src in range(num_nodes):
            dist = [-1] * num_nodes
            dist[src] = 0
            queue = [src]
            idx = 0
            while idx < len(queue):
                curr = queue[idx]
                idx += 1
                d = dist[curr]
                for nxt in adj[curr]:
                    if dist[nxt] == -1:
                        dist[nxt] = d + 1
                        total_inv_d += 1.0 / (d + 1)
                        queue.append(nxt)
        e_global = total_inv_d / (num_nodes * (num_nodes - 1)) if num_nodes > 1 else 0
        density = edge_count / (num_nodes * (num_nodes - 1) / 2) if num_nodes > 1 else 0
        score = e_global - density
        if score > best_score:
            best_score = score
            best_pct = pct

    return best_pct

def count_connected_components(adj, num_nodes=82):
    """Counts the number of connected components via BFS."""
    visited = [False] * num_nodes
    comp_count = 0
    for i in range(num_nodes):
        if not visited[i]:
            comp_count += 1
            queue = [i]
            visited[i] = True
            head = 0
            while head < len(queue):
                u = queue[head]
                head += 1
                for v in adj[u]:
                    if not visited[v]:
                        visited[v] = True
                        queue.append(v)
    return comp_count

# Directory paths
SOURCES_DIR = os.path.join(IMPORT_DIR, "sources", "enigma", "hcp_core")
ANATOMY_DIR = os.path.join(ROOT_DIR, "public", "data", "anatomy")
OUTPUT_CONNECTOME_DIR = os.path.join(ROOT_DIR, "public", "data", "enigma")
OUTPUT_JSON_PATH = os.path.join(OUTPUT_CONNECTOME_DIR, "graph.json")
OUTPUT_VARIANTS_DIR = os.path.join(OUTPUT_CONNECTOME_DIR, "variants")
OUTPUT_MANIFEST_PATH = os.path.join(OUTPUT_CONNECTOME_DIR, "manifest.json")

# Hand-made map: ENIGMA region -> Z-Anatomy structure keys, with how well they match.
# Replaces name matching, which put the insula on an artery and all three "pars" regions on one gyrus.
REGIONS_PATH = os.path.join(CURRENT_DIR, "..", "inputs", "regions.json")

# Standard MNI152 centroids converted to 3DNS space (1 mm = 0.001 m, brain centered at Y~1.616, Z~-0.005)
# Left hemisphere baseline: X is positive for Left (+X), negative for Right (-X) in Z-Anatomy.
CANONICAL_MNI_FALLBACK = {
    # Cortical Desikan-Killiany (34 per hemisphere)
    "bankssts": {"label": "Banks of superior temporal sulcus", "center_left": [0.047, 1.630, -0.032], "radius": 0.030},
    "caudalanteriorcingulate": {"label": "Caudal anterior cingulate cortex", "center_left": [0.009, 1.625, -0.040], "radius": 0.020},
    "caudalmiddlefrontal": {"label": "Caudal middle frontal gyrus", "center_left": [0.032, 1.660, 0.033], "radius": 0.035},
    "cuneus": {"label": "Cuneus cortex", "center_left": [0.010, 1.630, -0.074], "radius": 0.031},
    "entorhinal": {"label": "Entorhinal cortex", "center_left": [0.025, 1.590, -0.017], "radius": 0.022},
    "fusiform": {"label": "Fusiform gyrus", "center_left": [0.037, 1.600, -0.035], "radius": 0.035},
    "inferiorparietal": {"label": "Inferior parietal lobule", "center_left": [0.044, 1.652, -0.067], "radius": 0.035},
    "inferiortemporal": {"label": "Inferior temporal gyrus", "center_left": [0.051, 1.605, -0.026], "radius": 0.040},
    "isthmuscingulate": {"label": "Isthmus of cingulate gyrus", "center_left": [0.008, 1.632, -0.053], "radius": 0.022},
    "lateraloccipital": {"label": "Lateral occipital cortex", "center_left": [0.032, 1.624, -0.091], "radius": 0.035},
    "lateralorbitofrontal": {"label": "Lateral orbitofrontal cortex", "center_left": [0.028, 1.621, 0.047], "radius": 0.030},
    "lingual": {"label": "Lingual gyrus", "center_left": [0.017, 1.610, -0.066], "radius": 0.038},
    "medialorbitofrontal": {"label": "Medial orbitofrontal cortex", "center_left": [0.015, 1.615, 0.045], "radius": 0.028},
    "middletemporal": {"label": "Middle temporal gyrus", "center_left": [0.053, 1.615, -0.023], "radius": 0.045},
    "parahippocampal": {"label": "Parahippocampal gyrus", "center_left": [0.024, 1.600, -0.039], "radius": 0.025},
    "paracentral": {"label": "Paracentral lobule", "center_left": [0.008, 1.672, -0.035], "radius": 0.028},
    "parsopercularis": {"label": "Pars opercularis (Inferior frontal gyrus)", "center_left": [0.045, 1.635, 0.018], "radius": 0.025},
    "parsorbitalis": {"label": "Pars orbitalis (Inferior frontal gyrus)", "center_left": [0.040, 1.618, 0.042], "radius": 0.022},
    "parstriangularis": {"label": "Pars triangularis (Inferior frontal gyrus)", "center_left": [0.046, 1.630, 0.035], "radius": 0.025},
    "pericalcarine": {"label": "Pericalcarine cortex", "center_left": [0.013, 1.618, -0.065], "radius": 0.025},
    "postcentral": {"label": "Postcentral gyrus", "center_left": [0.039, 1.668, -0.019], "radius": 0.042},
    "posteriorcingulate": {"label": "Posterior cingulate cortex", "center_left": [0.009, 1.638, -0.042], "radius": 0.025},
    "precentral": {"label": "Precentral gyrus", "center_left": [0.036, 1.668, -0.006], "radius": 0.045},
    "precuneus": {"label": "Precuneus cortex", "center_left": [0.008, 1.658, -0.060], "radius": 0.038},
    "rostralanteriorcingulate": {"label": "Rostral anterior cingulate cortex", "center_left": [0.007, 1.624, 0.031], "radius": 0.022},
    "rostralmiddlefrontal": {"label": "Rostral middle frontal gyrus", "center_left": [0.032, 1.650, 0.048], "radius": 0.038},
    "superiorfrontal": {"label": "Superior frontal gyrus", "center_left": [0.014, 1.664, 0.024], "radius": 0.050},
    "superiorparietal": {"label": "Superior parietal lobule", "center_left": [0.020, 1.671, -0.065], "radius": 0.036},
    "superiortemporal": {"label": "Superior temporal gyrus", "center_left": [0.056, 1.622, -0.007], "radius": 0.045},
    "supramarginal": {"label": "Supramarginal gyrus", "center_left": [0.053, 1.656, -0.035], "radius": 0.036},
    "frontalpole": {"label": "Frontal pole", "center_left": [0.012, 1.608, 0.053], "radius": 0.020},
    "temporalpole": {"label": "Temporal pole", "center_left": [0.037, 1.597, 0.016], "radius": 0.025},
    "transversetemporal": {"label": "Transverse temporal cortex (Heschl)", "center_left": [0.042, 1.626, -0.027], "radius": 0.020},
    "insula": {"label": "Insular cortex", "center_left": [0.041, 1.643, -0.010], "radius": 0.035},
    # Subcortical (7 per hemisphere)
    "accumb": {"label": "Nucleus accumbens", "center_left": [0.010, 1.609, 0.007], "radius": 0.012},
    "amyg": {"label": "Amygdala", "center_left": [0.025, 1.610, 0.010], "radius": 0.014},
    "caud": {"label": "Caudate nucleus", "center_left": [0.018, 1.630, 0.004], "radius": 0.025},
    "hippo": {"label": "Hippocampus", "center_left": [0.026, 1.612, -0.007], "radius": 0.025},
    "pal": {"label": "Globus pallidus", "center_left": [0.021, 1.627, 0.006], "radius": 0.018},
    "put": {"label": "Putamen", "center_left": [0.025, 1.630, 0.008], "radius": 0.022},
    "thal": {"label": "Thalamus", "center_left": [0.012, 1.626, -0.008], "radius": 0.024},
}

def load_matrix(filename):
    filepath = os.path.join(SOURCES_DIR, filename)
    if not os.path.exists(filepath):
        ui.print_fatal(f"Required dataset file not found: {filepath}", "Please run 'npm run sync' first.")
        sys.exit(1)
    if HAVE_NUMPY:
        return np.loadtxt(filepath, delimiter=",", dtype=float)
    matrix = []
    with open(filepath, "r", encoding="utf-8") as f:
        for line in f:
            line_str = line.strip()
            if line_str:
                matrix.append([float(x) for x in line_str.split(",") if x.strip()])
    return matrix

def load_labels(filename):
    filepath = os.path.join(SOURCES_DIR, filename)
    if not os.path.exists(filepath):
        ui.print_fatal(f"Required label file not found: {filepath}", "Please run 'npm run sync' first.")
        sys.exit(1)
    with open(filepath, "r", encoding="utf-8") as f:
        line = f.read().strip()
    return [lbl.strip() for lbl in line.split(",") if lbl.strip()]

def parse_label(label):
    """'L_precentral' / 'Lthal' -> ('l', 'precentral') / ('l', 'thal')."""
    if label.startswith(("L_", "R_")):
        return label[0].lower(), label[2:].lower()
    if label.startswith(("L", "R")):
        return label[0].lower(), label[1:].lower()
    return "unspecified", label.lower()


def index_by_structure(node, index):
    """structure key -> every anatomy node (mesh or folder) carrying it."""
    key = node.get("structure")
    if key:
        index.setdefault(key, []).append(node)
    for child in node.get("children", []):
        index_by_structure(child, index)


def meshes_on_side(node, side):
    """Meshes under a node (itself included) on one side."""
    found = []
    stack = [node]
    while stack:
        n = stack.pop()
        if n.get("type") == "mesh" and n.get("side") == side:
            found.append(n)
        stack.extend(n.get("children", []))
    return found


def resolve_region(token, hemi, regions, by_structure):
    """Anatomy nodes for one region on one side, via its structure keys."""
    entry = regions.get(token)
    if entry is None:
        ui.print_fatal(f"Region '{token}' is missing from {os.path.basename(REGIONS_PATH)}.")
        sys.exit(1)
    side = {"l": "left", "r": "right"}.get(hemi)
    entities = []
    for key in entry["structures"]:
        nodes = by_structure.get(key)
        if not nodes:
            ui.print_fatal(f"Structure key '{key}' (region '{token}') has no node in the anatomy data.")
            sys.exit(1)
        on_side = [n for n in nodes if n.get("side") == side]
        if not on_side:
            # A structure without sides (a folder): its meshes on this side
            on_side = [m for n in nodes if not n.get("side") for m in meshes_on_side(n, side)]
        if not on_side:
            ui.print_warning(f"Structure '{key}' has nothing on the {side} side (region '{token}').")
        entities.extend(on_side)
    return entry, entities


def union_sphere(nodes):
    """Center and radius enclosing every node's bounding sphere."""
    nodes = [n for n in nodes if n.get("center")]
    if not nodes:
        return None, None
    center = [sum(n["center"][i] for n in nodes) / len(nodes) for i in range(3)]
    radius = max(math.dist(center, n["center"]) + n.get("radius", 0.0) for n in nodes)
    return [round(c, 5) for c in center], round(radius, 5)


def main():
    ui.clear_screen()
    ui.print_header("3DNS Connectome Graph Compiler")
    ui.print_info("Source dataset:", SOURCES_DIR)
    ui.print_info("Output destination:", OUTPUT_JSON_PATH)
    ui.print_divider()

    # 1. Load ENIGMA Labels & Matrices
    ctx_labels = load_labels("strucLabels_ctx.csv")    # 68 cortical
    sctx_labels = load_labels("strucLabels_sctx.csv")  # 14 subcortical
    
    all_labels = ctx_labels + sctx_labels
    if len(all_labels) != 82:
        ui.print_warning(f"Unexpected label count: {len(all_labels)} (expected 82).")

    ui.print_step(f"Loaded [info]{len(all_labels)}[/info] regional labels ([info]{len(sctx_labels)}[/info] subcortical, [info]{len(ctx_labels)}[/info] cortical).")

    sc_matrix = load_matrix("strucMatrix_with_sctx.csv")
    fc_matrix = load_matrix("funcMatrix_with_sctx.csv")

    if HAVE_NUMPY:
        sc_shape = sc_matrix.shape
        fc_shape = fc_matrix.shape
    else:
        sc_shape = (len(sc_matrix), len(sc_matrix[0]) if sc_matrix else 0)
        fc_shape = (len(fc_matrix), len(fc_matrix[0]) if fc_matrix else 0)

    if sc_shape != (82, 82) or fc_shape != (82, 82):
        ui.print_fatal(f"Matrix shape mismatch: SC {sc_shape}, FC {fc_shape}. Expected (82, 82).")
        sys.exit(1)

    # 2. Index the anatomy tree by structure key, load the region map
    by_structure = {}
    if os.path.exists(ANATOMY_DIR):
        for json_file in os.listdir(ANATOMY_DIR):
            if json_file.endswith(".json") and not json_file.startswith("palette"):
                try:
                    with open(os.path.join(ANATOMY_DIR, json_file), "r", encoding="utf-8") as f:
                        index_by_structure(json.load(f), by_structure)
                except Exception as e:
                    ui.print_warning(f"Could not index {json_file}: {e}")
    with open(REGIONS_PATH, "r", encoding="utf-8") as f:
        regions = json.load(f)["regions"]

    ui.print_step(f"Indexed [info]{len(by_structure)}[/info] structure keys; [info]{len(regions)}[/info] regions in the map.")
    ui.console.print()

    # 3. Cross-walk ENIGMA regions to 3D Nodes using Cyberpunk Progress Bar
    nodes = []
    matched_3d_count = 0

    with ui.get_progress() as progress:
        task = progress.add_task("Mapping 82 ENIGMA parcellations to 3D anatomical meshes...", total=len(all_labels))
        for i, label in enumerate(all_labels):
            node_type = "subcortical" if i >= len(ctx_labels) else "cortical"
            hemi, token = parse_label(label)
            entry, entities = resolve_region(token, hemi, regions, by_structure)

            node_id = f"{label.lower()}_node"
            hemi_str = "left" if hemi == "l" else ("right" if hemi == "r" else "midline")

            fallback_info = CANONICAL_MNI_FALLBACK.get(token)
            if fallback_info:
                base_c = fallback_info["center_left"]
                fallback_center = [base_c[0] if hemi == "l" else -base_c[0], base_c[1], base_c[2]]
                fallback_radius = fallback_info.get("radius", 0.02)
                region_label = f"{fallback_info['label']}.{hemi}" if hemi in ["l", "r"] else fallback_info["label"]
            else:
                fallback_center = [0.0, 1.630, 0.0]
                fallback_radius = 0.02
                region_label = label

            # The node is the region; the meshes only show where it is
            center, radius = union_sphere(entities)
            if entities and center and center[1] > 1.4:
                matched_3d_count += 1
            else:
                entities = []
                center, radius = fallback_center, fallback_radius

            nodes.append({
                "id": node_id,
                "label": region_label,
                "enigma_id": label,
                "index": i,
                "type": node_type,
                "hemisphere": hemi_str,
                # First mesh, for single-entity hover; entity_ids lists all of them
                "mesh_id": entities[0]["id"] if entities else None,
                "entity_ids": [n["id"] for n in entities],
                "structures": entry["structures"] if entities else [],
                "match": entry["match"] if entities else "none",
                "center": center,
                "radius": radius
            })
            progress.advance(task)

    ui.print_divider()
    ui.print_step(f"Spatially mapped [info]{len(nodes)}/{len(nodes)}[/info] nodes to 3D cranial space ([info]{matched_3d_count}[/info] mesh leaves, [info]{len(nodes) - matched_3d_count}[/info] canonical centroids).")

    # 4. Mathematical Optimization & Spectrum Solver (< 25 ms)
    non_zero_weights = []
    for r in range(82):
        for c in range(r + 1, 82):
            w = float(sc_matrix[r][c])
            if w > 0:
                non_zero_weights.append(w)

    min_w = min(non_zero_weights) if non_zero_weights else 0.0
    max_w = max(non_zero_weights) if non_zero_weights else 0.0
    p50_w = compute_percentile(non_zero_weights, 50)

    # Solve percolation threshold (Kruskal MST in O(E log E))
    percolation_pct, bottleneck_weight, bottleneck_edge = find_percolation_threshold(sc_matrix, non_zero_weights, len(nodes))
    # Solve cost-efficiency peak
    optimal_peak_pct = find_optimal_cost_efficiency(sc_matrix, non_zero_weights, max_pct=percolation_pct, num_nodes=len(nodes))

    # Biological Landmark Extraction
    b_u, b_v = bottleneck_edge
    deg_u = sum(1 for c in range(len(nodes)) if float(sc_matrix[b_u][c]) > 0)
    deg_v = sum(1 for c in range(len(nodes)) if float(sc_matrix[b_v][c]) > 0)
    bottleneck_idx = b_u if deg_u <= deg_v else b_v
    bottleneck_name = nodes[bottleneck_idx]["label"]

    cutoff_opt = compute_percentile(non_zero_weights, optimal_peak_pct)
    node_degrees = [0] * len(nodes)
    for r in range(len(nodes)):
        for c in range(r + 1, len(nodes)):
            if float(sc_matrix[r][c]) >= cutoff_opt:
                node_degrees[r] += 1
                node_degrees[c] += 1

    sorted_node_indices = sorted(range(len(nodes)), key=lambda i: node_degrees[i], reverse=True)
    top_hubs = [nodes[i]["label"] for i in sorted_node_indices[:3]]
    hubs_str = ", ".join(top_hubs)

    ui.console.print()
    ui.print_step("Anatomical Network Analysis:")
    ui.console.print(f"    [spacer]•[/spacer] [text]Core Brain Hubs:[/text] [primary]{hubs_str}[/primary] [spacer](dense multi-lane trunk highways)[/spacer]")
    ui.console.print(f"    [spacer]•[/spacer] [text]Critical Bottleneck:[/text] [info]{bottleneck_name}[/info] [spacer](severed from network if pruned above {percolation_pct:.1f}%)[/spacer]")
    ui.console.print(f"    [spacer]•[/spacer] [text]Optimal Routing Peak:[/text] [info]{optimal_peak_pct:.1f}%[/info] [spacer](highest global signal efficiency per wire count)[/spacer]")
    ui.print_divider()

    # Available Presets Table
    ui.console.print()
    ui.print_step("Available Density Presets:")

    table = Table(show_header=True, header_style="info", border_style="grid")
    table.add_column("ID", justify="right", style="info", width=4)
    table.add_column("Preset Configuration", style="text", width=42)
    table.add_column("Center / Scope", justify="right", style="info", width=16)
    table.add_column("Spectrum", justify="center", style="text", width=12)
    table.add_column("Topology & Purpose", style="text", width=38)

    table.add_row(
        "1",
        "[bold bright_yellow]Complete 100-Level Spectrum (recommended)[/]",
        f"{optimal_peak_pct:.1f}% (Peak)",
        "100 Files",
        "0% to 99% filtration with persistence scoring (1-100)"
    )
    table.add_row(
        "2",
        "Balanced 11-File Spectrum",
        f"{optimal_peak_pct:.1f}%",
        "11 Files (±5%)",
        "Cost-efficiency peak (63.5% - 73.5%), unified graph"
    )
    table.add_row(
        "3",
        "Core Neural Highways",
        "80.0%",
        "11 Files (±5%)",
        "Major trunk tracts only, prunes light bridges"
    )
    table.add_row(
        "4",
        "Full Exploratory Web",
        "55.0%",
        "11 Files (±5%)",
        "Dense mesh including light associative fibers"
    )
    table.add_row(
        "5",
        "Custom Configuration",
        "Custom",
        "User Defined",
        "Specify manual center, step increment, and spread"
    )

    ui.console.print(table)

    preset_choice = Prompt.ask(
        "\n[info]Select preset ID[/info] [spacer](Press Enter for 1 - Complete 100-Level Spectrum)[/spacer]",
        console=ui.console,
        default="1"
    ).strip()

    if preset_choice == "2":
        center_pct = optimal_peak_pct
        step_val = 1.0
        spread_val = 5
        total_files_count = 2 * spread_val + 1
        pct_spectrum = []
        for offset in range(-spread_val, spread_val + 1):
            target_p = round(center_pct + offset * step_val, 1)
            target_p = max(0.0, min(99.9, target_p))
            pct_spectrum.append((offset, target_p))
    elif preset_choice == "3":
        center_pct = 80.0
        step_val = 1.0
        spread_val = 5
        total_files_count = 2 * spread_val + 1
        pct_spectrum = []
        for offset in range(-spread_val, spread_val + 1):
            target_p = round(center_pct + offset * step_val, 1)
            target_p = max(0.0, min(99.9, target_p))
            pct_spectrum.append((offset, target_p))
    elif preset_choice == "4":
        center_pct = 55.0
        step_val = 1.0
        spread_val = 5
        total_files_count = 2 * spread_val + 1
        pct_spectrum = []
        for offset in range(-spread_val, spread_val + 1):
            target_p = round(center_pct + offset * step_val, 1)
            target_p = max(0.0, min(99.9, target_p))
            pct_spectrum.append((offset, target_p))
    elif preset_choice == "5":
        center_prompt = Prompt.ask(
            f"\n[info]?[/info] [text]Enter center percentile[/text] ([primary]0-99%[/primary], default: [info]{optimal_peak_pct:.1f}[/info])",
            console=ui.console,
            default=f"{optimal_peak_pct:.1f}"
        )
        try:
            center_pct = float(center_prompt.strip())
        except Exception:
            center_pct = optimal_peak_pct

        step_prompt = Prompt.ask(
            "[info]?[/info] [text]Enter step increment in %[/text] ([primary]e.g. 1.0[/primary], default: [info]1.0[/info])",
            console=ui.console,
            default="1.0"
        )
        try:
            step_val = max(0.1, float(step_prompt.strip()))
        except Exception:
            step_val = 1.0

        spread_prompt = Prompt.ask(
            "[info]?[/info] [text]Enter steps on each side[/text] ([primary]default: 5 -> 11 files[/primary])",
            console=ui.console,
            default="5"
        )
        try:
            spread_val = max(1, int(spread_prompt.strip()))
        except Exception:
            spread_val = 5

        total_files_count = 2 * spread_val + 1
        pct_spectrum = []
        for offset in range(-spread_val, spread_val + 1):
            target_p = round(center_pct + offset * step_val, 1)
            target_p = max(0.0, min(99.9, target_p))
            pct_spectrum.append((offset, target_p))
    else:
        # Default: 1 - Complete 100-Level Spectrum (0% to 99%)
        center_pct = optimal_peak_pct
        step_val = 1.0
        total_files_count = 100
        pct_spectrum = [(p - int(round(optimal_peak_pct)), float(p)) for p in range(100)]

    ui.console.print()
    ui.print_step(
        f"Compiling [info]{total_files_count}[/info]-point spectrum centered at [info]{center_pct:.1f}%[/info] "
        f"(range: [primary]{pct_spectrum[0][1]:.1f}%[/primary] to [primary]{pct_spectrum[-1][1]:.1f}%[/primary], step: [info]{step_val:.1f}%[/info])."
    )

    # 5. Build and Export Spectrum of Graphs with Persistence Scoring
    os.makedirs(OUTPUT_CONNECTOME_DIR, exist_ok=True)
    os.makedirs(OUTPUT_VARIANTS_DIR, exist_ok=True)

    manifest_variants = []
    num_nodes = len(nodes)
    possible_edges = num_nodes * (num_nodes - 1) // 2
    sorted_weights = sorted(non_zero_weights)

    with ui.get_progress() as progress:
        task = progress.add_task(f"Generating {total_files_count}-file connectome spectrum...", total=len(pct_spectrum))
        
        for offset, p_val in pct_spectrum:
            cutoff = compute_percentile(non_zero_weights, p_val)
            edges = []
            adj = [[] for _ in range(num_nodes)]
            sc_fc_count = 0

            for r in range(num_nodes):
                for c in range(r + 1, num_nodes):
                    sc_val = float(sc_matrix[r][c])
                    fc_val = float(fc_matrix[r][c])

                    if sc_val >= cutoff:
                        adj[r].append(c)
                        adj[c].append(r)
                        src_id = nodes[r]["id"]
                        tgt_id = nodes[c]["id"]
                        edge_id = f"e_{nodes[r]['enigma_id']}_{nodes[c]['enigma_id']}"
                        is_joint = abs(fc_val) > 0.1
                        if is_joint:
                            sc_fc_count += 1

                        # Persistence Rank: percentage of 100 filtration slices this edge survives
                        idx = bisect.bisect_right(sorted_weights, sc_val)
                        rank_pct = (idx / len(sorted_weights)) * 100.0
                        persistence = max(1, min(100, int(math.ceil(rank_pct))))

                        edges.append({
                            "id": edge_id,
                            "source": src_id,
                            "target": tgt_id,
                            "structural_weight": round(sc_val, 4),
                            "functional_weight": round(fc_val, 4),
                            "persistence": persistence,
                            "type": "structural_and_functional" if is_joint else "structural"
                        })

            is_connected = (count_connected_components(adj, num_nodes) == 1)
            is_optimal = (int(round(p_val)) == int(round(optimal_peak_pct))) if len(pct_spectrum) == 100 else (offset == 0)

            # Format filename
            p_str = f"{p_val:.1f}".replace(".", "_") if not p_val.is_integer() else f"{int(p_val)}"
            variant_rel_path = f"variants/graph_p{p_str}.json"
            variant_abs_path = os.path.join(OUTPUT_VARIANTS_DIR, f"graph_p{p_str}.json")

            payload = {
                "metadata": {
                    "title": "3DNS Human Connectome Graph",
                    "source": "ENIGMA Toolbox (Human Connectome Project Normative Connectome)",
                    "parcellation": "Desikan-Killiany (68 cortex) + Subcortical (14 nuclei)",
                    "generated_at": datetime.now(timezone.utc).isoformat(),
                    "percentile": p_val,
                    "cutoff_weight": round(cutoff, 4),
                    "optimal_percentile": optimal_peak_pct,
                    "percolation_percentile": percolation_pct,
                    "persistence_metric": "survival_count_0_to_100",
                    "node_count": num_nodes,
                    "edge_count": len(edges),
                    "density": round(len(edges) / possible_edges, 4) if possible_edges else 0,
                    "is_connected": is_connected,
                    "is_optimal": is_optimal,
                    "matched_3d_meshes": matched_3d_count
                },
                "nodes": nodes,
                "edges": edges
            }

            # Write variant file
            with open(variant_abs_path, "w", encoding="utf-8") as f:
                json.dump(payload, f, indent=2)

            # If optimal center, also write main graph.json
            if is_optimal:
                with open(OUTPUT_JSON_PATH, "w", encoding="utf-8") as f:
                    json.dump(payload, f, indent=2)

            manifest_variants.append({
                "offset": offset,
                "percentile": p_val,
                "cutoff_weight": round(cutoff, 4),
                "edge_count": len(edges),
                "density_pct": round((len(edges) / possible_edges) * 100, 1) if possible_edges else 0,
                "is_connected": is_connected,
                "is_optimal": is_optimal,
                "file": "graph.json" if is_optimal else variant_rel_path
            })

            progress.advance(task)

    # 6. Export Catalog Manifest
    manifest_payload = {
        "title": "3DNS Connectome Spectrum Catalog",
        "parcellation": "Desikan-Killiany (68 cortex) + Subcortical (14 nuclei)",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "node_count": num_nodes,
        "matched_3d_meshes": matched_3d_count,
        "center_percentile": center_pct,
        "optimal_percentile": optimal_peak_pct,
        "percolation_percentile": percolation_pct,
        "persistence_metric": "survival_count_0_to_100",
        "step_size": step_val,
        "total_variants": len(manifest_variants),
        "default_file": "graph.json",
        "variants": manifest_variants
    }

    with open(OUTPUT_MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest_payload, f, indent=2)

    # 7. Stylized Cyberpunk Spectrum Report Table
    ui.console.print()
    if len(manifest_variants) > 15:
        milestone_pcts = {0, 10, 25, 50, int(round(optimal_peak_pct)), int(round(percolation_pct)), 80, 90, 95, 99}
        items_to_render = []
        seen_p = set()
        for item in manifest_variants:
            p_int = int(round(item["percentile"]))
            if (p_int in milestone_pcts or item["is_optimal"]) and p_int not in seen_p:
                seen_p.add(p_int)
                items_to_render.append(item)
        items_to_render.sort(key=lambda x: x["percentile"])
        ui.print_step(f"Connectome Spectrum Report (Displaying {len(items_to_render)}/{len(manifest_variants)} Key Topological Milestones):")
    else:
        ui.print_step("Connectome Multi-Density Spectrum Report:")
        items_to_render = manifest_variants

    table = Table(show_header=True, header_style="info", border_style="grid")
    table.add_column("Milestone / Step", style="text", justify="center", width=18)
    table.add_column("Percentile", justify="right", style="text", width=12)
    table.add_column("Cutoff", justify="right", style="text", width=10)
    table.add_column("Edges", justify="right", style="primary", width=10)
    table.add_column("Density", justify="right", style="text", width=10)
    table.add_column("Network Topology", justify="center", width=18)
    table.add_column("Export Target", style="spacer", width=30)

    for item in items_to_render:
        is_opt = item["is_optimal"]
        is_perc = (int(round(item["percentile"])) == int(round(percolation_pct)))
        if is_opt:
            step_label = "[bold bright_yellow]Optimal Peak[/]"
        elif is_perc:
            step_label = "[bold #00FFFF]Bottleneck[/]"
        elif item["percentile"] == 0:
            step_label = "[text]Full Web[/]"
        elif item["percentile"] == 99:
            step_label = "[primary]Core Trunk[/]"
        else:
            step_label = f"P{int(round(item['percentile']))}" if len(manifest_variants) == 100 else (f"+{item['offset']}" if item['offset'] > 0 else f"{item['offset']}")
            
        topo_label = "[#00FFFF]✓ CONNECTED[/]" if item["is_connected"] else "[bold bright_red]✖ FRAGMENTED[/]"
        pct_styled = f"[bold bright_yellow]{item['percentile']:.1f}%[/]" if is_opt else f"{item['percentile']:.1f}%"
        edge_styled = f"[bold bright_yellow]{item['edge_count']}[/]" if is_opt else str(item["edge_count"])
        
        table.add_row(
            step_label,
            pct_styled,
            f"{item['cutoff_weight']:.2f}",
            edge_styled,
            f"{item['density_pct']:.1f}%",
            topo_label,
            item["file"]
        )

    ui.console.print(table)
    ui.print_divider()
    ui.print_step(f"Default optimal graph exported to: [info]{OUTPUT_JSON_PATH}[/info]")
    ui.print_step(f"Catalog manifest exported to: [info]{OUTPUT_MANIFEST_PATH}[/info]")
    ui.print_step(f"Exported [info]{len(manifest_variants)}[/info] variant graphs into: [info]{OUTPUT_VARIANTS_DIR}[/info]")

if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        ui.console.print()
        ui.print_info("Execution interrupted by user.")
        sys.exit(0)
    except Exception as e:
        ui.print_fatal("Connectome compilation failed:", str(e))
        sys.exit(1)
