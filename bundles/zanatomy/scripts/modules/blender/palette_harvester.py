import bpy
import json
import os
import sys
import re

# Output directory passed via environment variable or default
OUTPUT_DIR = os.getenv("PIPELINE_OUTPUT_JSON_DIR")
if not OUTPUT_DIR:
    ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
    OUTPUT_DIR = os.path.join(ROOT_DIR, "extensions", "datasets", "zanatomy", "data", "anatomy")

os.makedirs(OUTPUT_DIR, exist_ok=True)
OUT_PATH = os.path.join(OUTPUT_DIR, "palette.source.json")

SKIP_GROUPS = ("Comic", "Cross")

# Mapping base classes to high-level tissue groups
TISSUE_GROUP_MAP = {
    # Skeletal
    "bone": "bone",
    "cartilage": "cartilage",
    "ligament": "cartilage",
    "articular capsule": "connective",
    "suture": "suture",
    "teeth": "tooth",
    "teeth-roots": "tooth",
    "dentine": "tooth",
    # Muscular
    "abductor": "muscle",
    "adductor": "muscle",
    "flexion": "muscle",
    "extension": "muscle",
    "levator": "muscle",
    "depressor": "muscle",
    "internal rotator": "muscle",
    "external rotation": "muscle",
    "biarticular": "muscle",
    "superficial": "muscle",
    "orbicularis/constrictor": "muscle",
    "ingestion": "muscle",
    "masticator": "muscle",
    "phonation": "muscle",
    "diaphragm": "muscle",
    "flexion hand/foot": "muscle",
    "flexion fingers": "muscle",
    "extensor extremities": "muscle",
    "extension hand/foot": "muscle",
    "trapezius": "muscle",
    "tendon": "tendon",
    "fascia": "fascia",
    "bursa": "bursa",
    # Cardiovascular
    "artery": "artery",
    "pulmonary artery": "artery",
    "vein": "vein",
    "pulmonary vein": "vein",
    # Lymphoid
    "lymph": "lymph",
    # Nervous
    "nerve": "nerve",
    "brain": "cortex",
    "brain-inner": "sulcus_depth",
    "frontal lobe": "cortex",
    "parietal lobe": "cortex",
    "temporal lobe": "cortex",
    "occipital lobe": "cortex",
    "limbic lobe": "cortex",
    "insula": "cortex",
    "interlobar sulci": "cortex",
    "cerebellum": "cerebellum",
    "white matter": "white_matter",
    "nucleus": "nucleus",
    "nucleus (afferent fibers)": "nucleus",
    "nucleus (efferent fibers)": "nucleus",
    "lcr": "fluid",
    # Sense Organs
    "eye": "sensory",
    "cornea": "sensory",
    "iris": "sensory",
    # Visceral
    "organ": "viscera",
    "gland": "gland",
    "mucosa": "mucosa",
    "lung": "lung",
    "lung-base": "lung",
    "bronchi": "airway",
    "ductus": "duct",
    "intestine": "digestive",
    "gallbladder": "viscera",
    "peritoneum": "peritoneum",
    "fat": "adipose",
}

def rgba_to_hex(rgba_list):
    if rgba_list is None:
        return None
    r, g, b = rgba_list[:3]
    # Gamma 2.2 approximation for sRGB hex display
    def c2h(v):
        val = max(0.0, min(1.0, float(v))) ** (1.0 / 2.2)
        return int(round(val * 255))
    return f"#{c2h(r):02x}{c2h(g):02x}{c2h(b):02x}"

def group_output_socket(group_node, out_sock):
    tree = group_node.node_tree
    outs = [n for n in tree.nodes if n.type == 'GROUP_OUTPUT']
    outs.sort(key=lambda n: not getattr(n, "is_active_output", True))
    for n in outs:
        for s in n.inputs:
            if s.identifier == out_sock.identifier:
                return s
    return None

def upstream(sock, stack):
    if not sock.is_linked:
        return None
    link = sock.links[0]
    fn, fs = link.from_node, link.from_socket
    while fn.type == 'REROUTE':
        if not fn.inputs[0].is_linked:
            return None
        link = fn.inputs[0].links[0]
        fn, fs = link.from_node, link.from_socket
    if fn.type == 'GROUP_INPUT':
        if not stack:
            return None
        parent = stack[-1]
        for s in parent.inputs:
            if s.identifier == fs.identifier:
                return ("PARENT_INPUT", s, stack[:-1])
        return None
    if fn.type == 'GROUP' and fn.node_tree:
        inner = group_output_socket(fn, fs)
        if inner is None:
            return None
        return ("GROUP_OUT", inner, stack + [fn])
    return (fn, fs, stack)

def depends_on_key(sock, stack, depth=0):
    if depth > 25 or not sock.is_linked:
        return False
    up = upstream(sock, stack)
    if up is None:
        return False
    a, b, st = up
    if a in ("PARENT_INPUT", "GROUP_OUT"):
        return depends_on_key(b, st, depth + 1)
    if a.type == 'ATTRIBUTE' and getattr(a, "attribute_name", None) == 'key_color':
        return True
    return any(depends_on_key(i, st, depth + 1) for i in a.inputs if i.is_linked)

def rgba(v):
    v = list(v)[:4]
    while len(v) < 4:
        v.append(1.0)
    return [round(float(x), 4) for x in v]

def lerp(a, b, t):
    if a is None: return b
    if b is None: return a
    return [round(a[i] * (1 - t) + b[i] * t, 4) for i in range(4)]

def mix_sockets(n):
    if n.type == 'MIX':
        fac = next((s for s in n.inputs if s.name == 'Factor' and s.enabled), n.inputs[0])
        cols = [s for s in n.inputs if s.type == 'RGBA' and s.enabled]
        return fac, cols[0], cols[1]
    fac = n.inputs.get('Fac')
    return fac, n.inputs.get('Color1'), n.inputs.get('Color2')

def trace(sock, stack, flags, depth=0):
    if depth > 30 or not sock.is_linked:
        if hasattr(sock, "default_value") and sock.type == 'RGBA':
            return rgba(sock.default_value), None
        return None, None
    up = upstream(sock, stack)
    if up is None:
        return None, None
    a, b, st = up
    if a in ("PARENT_INPUT", "GROUP_OUT"):
        return trace(b, st, flags, depth + 1)
    n = a
    t = n.type
    if t == 'RGB':
        return rgba(n.outputs[0].default_value), None
    if t == 'GAMMA':
        c, k = trace(n.inputs['Color'], st, flags, depth + 1)
        g = n.inputs['Gamma'].default_value if not n.inputs['Gamma'].is_linked else 1.0
        f = (lambda x: None if x is None else [round(max(x[0], 0) ** g, 4), round(max(x[1], 0) ** g, 4), round(max(x[2], 0) ** g, 4), x[3]])
        return f(c), f(k)
    if t in ('MIX', 'MIX_RGB'):
        fac, A, B = mix_sockets(n)
        if fac.is_linked and depends_on_key(fac, st):
            nat, _ = trace(A, st, flags, depth + 1)
            key, _ = trace(B, st, flags, depth + 1)
            flags.add("key_switch")
            return nat, key
        an, ak = trace(A, st, flags, depth + 1)
        bn, bk = trace(B, st, flags, depth + 1)
        if fac.is_linked:
            return an, ak
        f = float(fac.default_value)
        return lerp(an, bn, f), (lerp(ak or an, bk or bn, f) if (ak or bk) else None)
    if t == 'VALTORGB':
        f = n.inputs[0]
        if f.is_linked:
            return rgba(n.color_ramp.evaluate(0.5)), None
        return rgba(n.color_ramp.evaluate(f.default_value)), None
    if t in ('HUE_SAT', 'BRIGHTCONTRAST', 'INVERT', 'CURVE_RGB'):
        ci = n.inputs.get('Color')
        return trace(ci, st, flags, depth + 1) if ci else (None, None)
    return None, None

def find_bsdfs(tree, stack, acc, depth=0):
    if depth > 5 or tree is None:
        return
    for n in tree.nodes:
        if n.type in ('BSDF_PRINCIPLED', 'BSDF_DIFFUSE'):
            acc.append((n, stack))
    for n in tree.nodes:
        if n.type == 'GROUP' and n.node_tree and not any(s in n.node_tree.name for s in SKIP_GROUPS):
            find_bsdfs(n.node_tree, stack + [n], acc, depth + 1)

def harvest_material(m):
    rec = {"natural": None, "key": None, "alpha": 1.0, "notes": []}
    if not m.use_nodes or not m.node_tree:
        rec["natural"] = rgba(m.diffuse_color)
        rec["notes"] = ["no_nodes"]
        return rec
    bsdfs = []
    find_bsdfs(m.node_tree, [], bsdfs)
    flags = set()
    for n, st in bsdfs:
        sock = n.inputs.get('Base Color') or n.inputs.get('Color')
        nat, key = trace(sock, st, flags)
        if nat is not None:
            rec["natural"], rec["key"] = nat, key
            a = n.inputs.get('Alpha')
            if a is not None and not a.is_linked:
                rec["alpha"] = round(float(a.default_value), 3)
            break
    rec["notes"] = sorted(flags)
    return rec

def classify_material(name, harvest_rec):
    base_class = re.sub(r'[-.]\d+$', '', name).strip()
    base_lower = base_class.lower()

    # Determine tissue group
    tissue_group = TISSUE_GROUP_MAP.get(base_lower, "other")

    # Determine key kind
    key_kind = None
    has_key = harvest_rec.get("key") is not None
    if has_key:
        if re.search(r'[-.]\d+$', name):
            # Numbered variant -> contrast coloring
            key_kind = "contrast"
        elif tissue_group == "muscle" or "lobe" in base_lower or "sulci" in base_lower:
            # Semantic muscle function or brain lobe -> category coloring
            key_kind = "category"
        else:
            key_kind = "category"

    return base_class, tissue_group, key_kind

def main():
    print("PIPELINE_LOG: Palette Harvester started")

    # Find all materials used by objects in relevant collections
    used_materials = set()
    for coll in bpy.data.collections:
        if not (coll.name[:1].isdigit() and ":" in coll.name):
            continue
        if "insertions" in coll.name.lower() or "regions of human body" in coll.name.lower():
            continue
        for o in coll.all_objects:
            if o.type in ('MESH', 'CURVE') and not o.name.endswith(('.g', '.j')):
                for s in o.material_slots:
                    if s.material:
                        used_materials.add(s.material.name)

    print(f"PIPELINE_LOG: Identified {len(used_materials)} unique materials in use")

    # Sort material names alphabetically for deterministic tag ID assignment (1-indexed)
    sorted_mat_names = sorted(used_materials)

    materials_dict = {}
    tag_to_name = {}
    name_to_tag = {}

    for idx, mat_name in enumerate(sorted_mat_names, start=1):
        m = bpy.data.materials.get(mat_name)
        if not m:
            continue

        harvest_rec = harvest_material(m)
        base_class, tissue_group, key_kind = classify_material(mat_name, harvest_rec)

        nat_color = harvest_rec["natural"] or [0.8, 0.8, 0.8, 1.0]
        key_color = harvest_rec["key"]

        entry = {
            "id": idx,
            "name": mat_name,
            "base_class": base_class,
            "tissue_group": tissue_group,
            "natural": nat_color,
            "natural_hex": rgba_to_hex(nat_color),
            "key": key_color,
            "key_hex": rgba_to_hex(key_color),
            "key_kind": key_kind,
            "alpha": harvest_rec["alpha"],
            "notes": harvest_rec["notes"]
        }

        materials_dict[mat_name] = entry
        tag_to_name[str(idx)] = mat_name
        name_to_tag[mat_name] = idx

    palette_payload = {
        "version": "1.0",
        "total_materials": len(materials_dict),
        "materials": materials_dict,
        "tag_to_name": tag_to_name,
        "name_to_tag": name_to_tag
    }

    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(palette_payload, f, indent=2)

    print(f"PIPELINE_LOG: Harvested {len(materials_dict)} materials to {OUT_PATH}")
    print("PIPELINE_LOG: PALETTE_HARVEST_DONE")

if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        import traceback
        traceback.print_exc()
        sys.exit(1)
