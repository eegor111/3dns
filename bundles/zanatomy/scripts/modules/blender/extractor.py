import bpy
import json
import os
import sys
import mathutils
import re

OUTPUT_JSON_DIR = os.getenv("PIPELINE_OUTPUT_JSON_DIR")
if not OUTPUT_JSON_DIR:
    ROOT_DIR_FALLBACK = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
    OUTPUT_JSON_DIR = os.path.join(ROOT_DIR_FALLBACK, "extensions", "datasets", "zanatomy", "data", "anatomy")
os.makedirs(OUTPUT_JSON_DIR, exist_ok=True)

# Load existing JSON files into memory to preserve state (like 'chunk' flags)
existing_data = {}
for f in os.listdir(OUTPUT_JSON_DIR):
    if f.endswith(".json") and not f.startswith("palette."):
        filepath = os.path.join(OUTPUT_JSON_DIR, f)
        try:
            with open(filepath, 'r', encoding="utf-8") as json_f:
                data = json.load(json_f)
                if isinstance(data, dict) and data.get("type") == "folder":
                    existing_data[f] = data
        except Exception:
            pass

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if ROOT_DIR not in sys.path: sys.path.append(ROOT_DIR)
from modules.utils import sanitize_filename

RULES_FILE = os.path.abspath(os.path.join(ROOT_DIR, "..", "inputs", "chunk_rules.json"))
CHUNK_RULES = {}
if os.path.exists(RULES_FILE):
    try:
        with open(RULES_FILE, "r") as rf:
            CHUNK_RULES = json.load(rf)
    except Exception as e:
        print(f"PIPELINE_LOG: Warning loading chunk_rules.json: {e}")

PALETTE_FILE = os.path.join(OUTPUT_JSON_DIR, "palette.source.json")
PALETTE_DATA = {}
if os.path.exists(PALETTE_FILE):
    try:
        with open(PALETTE_FILE, "r", encoding="utf-8") as pf:
            PALETTE_DATA = json.load(pf)
    except Exception as e:
        print(f"PIPELINE_LOG: Warning loading palette.source.json: {e}")
PALETTE_MATERIALS = PALETTE_DATA.get("materials", {})
NAME_TO_TAG = PALETTE_DATA.get("name_to_tag", {})

def should_ignore_object(obj_name):
    for pattern in CHUNK_RULES.get("ignore_patterns", []):
        if re.search(pattern, obj_name):
            return True
    return False

def determine_chunk(obj_name, clean_name, system_name, prev_tree, parent_is_hard_detail=False):
    # 1. Blacklist / Hard detail check (parent folder or regex pattern)
    if parent_is_hard_detail:
        return "detail", "detail"

    for pattern in CHUNK_RULES.get("blacklist_patterns", CHUNK_RULES.get("hard_detail_patterns", [])):
        if re.search(pattern, obj_name) or re.search(pattern, clean_name):
            return "detail", "detail"

    # 2. Whole-System Whitelist (e.g. Nervous System defaults to core for non-blacklisted items)
    whitelist_systems = CHUNK_RULES.get("whitelist_systems", [])
    if system_name in whitelist_systems:
        return "core", "core"

    # 3. Whitelist keywords for specific systems (Muscular, Visceral, Skeletal)
    whitelist_keywords = CHUNK_RULES.get("whitelist_keywords", CHUNK_RULES.get("core_whitelist", {})).get(system_name, [])
    clean_lower = clean_name.lower()
    for allowed in whitelist_keywords:
        if allowed.lower() in clean_lower:
            return "core", "core"

    # 4. Check UI override from previous export (Tier 2 UI manual triage)
    if prev_tree:
        old_node = find_node_in_tree(prev_tree, obj_name)
        if old_node and "chunk" in old_node:
            return old_node["chunk"], old_node.get("lock", None)

    # 5. Fallback to system default for unlisted gray-area items (freely toggleable)
    system_defaults = CHUNK_RULES.get("system_defaults", {})
    return system_defaults.get(system_name, "core"), None

def find_node_in_tree(tree, target_id):
    if tree.get("id") == target_id:
        return tree
    for child in tree.get("children", []):
        res = find_node_in_tree(child, target_id)
        if res:
            return res
    return None

def get_object_world_aabb(obj):
    if obj.type not in ['MESH', 'CURVE']:
        return None
    if obj.type == 'MESH' and (not obj.data.polygons or len(obj.data.vertices) == 0):
        return None
    try:
        corners = [obj.matrix_world @ mathutils.Vector(corner) for corner in obj.bound_box]
        min_pt = mathutils.Vector((min(v.x for v in corners), min(v.y for v in corners), min(v.z for v in corners)))
        max_pt = mathutils.Vector((max(v.x for v in corners), max(v.y for v in corners), max(v.z for v in corners)))
        return min_pt, max_pt
    except Exception:
        return None

def merge_aabbs(boxes):
    valid_boxes = [b for b in boxes if b is not None]
    if not valid_boxes:
        return None
    min_pt = mathutils.Vector((
        min(b[0].x for b in valid_boxes),
        min(b[0].y for b in valid_boxes),
        min(b[0].z for b in valid_boxes)
    ))
    max_pt = mathutils.Vector((
        max(b[1].x for b in valid_boxes),
        max(b[1].y for b in valid_boxes),
        max(b[1].z for b in valid_boxes)
    ))
    return min_pt, max_pt

def process_object_hierarchy(obj, system_name, prev_tree=None, parent_is_hard_detail=False):
    # Check if object is in ignore_patterns (e.g. bone muscle insertion patches)
    if should_ignore_object(obj.name):
        return None, None

    is_folder = False
    
    curve_poly_count = 0
    curve_vert_count = 0
    if obj.type == 'CURVE':
        try:
            dg = bpy.context.evaluated_depsgraph_get()
            eval_obj = obj.evaluated_get(dg)
            mesh = eval_obj.to_mesh()
            curve_poly_count = len(mesh.polygons)
            curve_vert_count = len(mesh.vertices)
            eval_obj.to_mesh_clear()
        except Exception:
            curve_poly_count = 0
            curve_vert_count = 0

    if obj.type not in ['MESH', 'CURVE']:
        is_folder = True
    elif obj.type == 'MESH' and (not obj.data or len(obj.data.polygons) == 0):
        # Z-Anatomy has 0-polygon vertex/edge stub meshes; treat as folder (pruned below if childless)
        is_folder = True
    elif obj.type == 'CURVE' and curve_poly_count == 0:
        # 1D wire/modifier helper curves with 0 surface polygons; treat as folder (pruned below if childless)
        is_folder = True
    elif obj.name.endswith('.g') or obj.name.endswith('.j'):
        is_folder = True
    elif obj.hide_viewport or obj.hide_get():
        is_folder = True
        
    clean_name = obj.name
    if ":" in clean_name:
        clean_name = clean_name.split(":", 1)[-1].strip()
    if clean_name.endswith('.g') or clean_name.endswith('.j'):
        clean_name = clean_name[:-2]
    clean_name = clean_name.replace("&", "and")
        
    # Check if this folder itself is a hard detail folder (by exact name OR regex blacklist_patterns)
    is_hard_detail = parent_is_hard_detail
    if is_folder and not is_hard_detail:
        for fld in CHUNK_RULES.get("blacklist_folders", CHUNK_RULES.get("hard_detail_folders", [])):
            if obj.name == fld or clean_name == fld or clean_name.rstrip('.gj') == fld.rstrip('.gj'):
                is_hard_detail = True
                break
        if not is_hard_detail:
            for pattern in CHUNK_RULES.get("blacklist_patterns", CHUNK_RULES.get("hard_detail_patterns", [])):
                if re.search(pattern, obj.name) or re.search(pattern, clean_name):
                    is_hard_detail = True
                    break

    node = {
        "id": obj.name,
        "name": clean_name,
        "type": "folder" if is_folder else "mesh",
        "children": []
    }
    
    if not is_folder:
        chunk_val, lock_type = determine_chunk(obj.name, clean_name, system_name, prev_tree, is_hard_detail)
        node["chunk"] = chunk_val
        node["lock"] = lock_type
        node["locked"] = bool(lock_type)
        if lock_type == "detail":
            is_hard_detail = True

        tags = []
        tissues = []
        for slot in obj.material_slots:
            if slot.material and slot.material.name in NAME_TO_TAG:
                t_id = NAME_TO_TAG[slot.material.name]
                if t_id not in tags:
                    tags.append(t_id)
                tg = PALETTE_MATERIALS.get(slot.material.name, {}).get("tissue_group")
                if tg and tg not in tissues:
                    tissues.append(tg)
        if tags:
            node["tags"] = tags
        if tissues:
            node["tissues"] = tissues
    else:
        if is_hard_detail:
            node["lock"] = "detail"
            node["locked"] = True
        elif system_name in CHUNK_RULES.get("whitelist_systems", []):
            node["lock"] = "core"
            node["locked"] = True
        else:
            node["lock"] = None
            node["locked"] = False
    
    my_box = None
    if not is_folder and obj.type == 'MESH':
        node["poly_count"] = len(obj.data.polygons)
        node["vert_count"] = len(obj.data.vertices)
        my_box = get_object_world_aabb(obj)
        
    elif not is_folder and obj.type == 'CURVE':
        node["poly_count"] = curve_poly_count
        node["vert_count"] = curve_vert_count
        my_box = get_object_world_aabb(obj)
        
    children_nodes = []
    child_boxes = []
    
    for child in obj.children:
        child_node, child_box = process_object_hierarchy(child, system_name, prev_tree, is_hard_detail)
        if child_node:
            children_nodes.append(child_node)
            if child_box:
                child_boxes.append(child_box)
            
    if is_folder and not children_nodes:
        return None, None
        
    node["children"] = children_nodes
    
    all_boxes = ([my_box] if my_box else []) + child_boxes
    node_box = merge_aabbs(all_boxes)
    
    if node_box:
        center = (node_box[0] + node_box[1]) / 2.0
        radius = (node_box[1] - node_box[0]).length / 2.0
        # Convert Blender coords (Z-up, Y-forward) to Three.js coords (Y-up, -Y is Z depth)
        node["center"] = [round(center.x, 5), round(center.z, 5), round(-center.y, 5)]
        node["radius"] = round(radius, 5)
    else:
        node["center"] = [0.0, 0.0, 0.0]
        node["radius"] = 0.0
        
    return node, node_box

def build_graph(collection, system_name, prev_tree=None):
    clean_coll_name = collection.name.split(":", 1)[-1].strip() if ":" in collection.name else collection.name
    clean_coll_name = clean_coll_name.replace("&", "and")
    
    is_sys_whitelisted = clean_coll_name in CHUNK_RULES.get("whitelist_systems", []) or collection.name in CHUNK_RULES.get("whitelist_systems", [])
    node = {
        "id": collection.name,
        "name": clean_coll_name,
        "type": "collection",
        "lock": "core" if is_sys_whitelisted else None,
        "locked": is_sys_whitelisted,
        "children": []
    }
    
    children_nodes = []
    child_boxes = []
    
    for child_coll in collection.children:
        if child_coll.hide_viewport or child_coll.name.endswith('.j') or child_coll.name.endswith('.g'):
            continue
        child_node, child_box = build_graph(child_coll, system_name, prev_tree)
        if child_node and child_node["children"]:
            children_nodes.append(child_node)
            if child_box:
                child_boxes.append(child_box)
            
    for obj in collection.objects:
        if obj.parent is not None and obj.parent.name in collection.objects:
            continue
            
        child_node, child_box = process_object_hierarchy(obj, system_name, prev_tree)
        if child_node:
            children_nodes.append(child_node)
            if child_box:
                child_boxes.append(child_box)
            
    node["children"] = children_nodes
    
    node_box = merge_aabbs(child_boxes)
    if node_box:
        center = (node_box[0] + node_box[1]) / 2.0
        radius = (node_box[1] - node_box[0]).length / 2.0
        # Convert Blender coords (Z-up, Y-forward) to Three.js coords (Y-up, -Y is Z depth)
        node["center"] = [round(center.x, 5), round(center.z, 5), round(-center.y, 5)]
        node["radius"] = round(radius, 5)
    else:
        node["center"] = [0.0, 0.0, 0.0]
        node["radius"] = 0.0
            
    return node, node_box

def flatten_wrapper_folders(node):
    if "children" in node:
        for i, child in enumerate(node["children"]):
            node["children"][i] = flatten_wrapper_folders(child)
            
    if "children" in node and len(node["children"]) == 1:
        only_child = node["children"][0]
        if only_child.get("type") == "folder" and only_child.get("name") == node.get("name"):
            node["children"] = only_child.get("children", [])
            
    return node

def main():
    print("PIPELINE_LOG: Extractor started inside Blender")
    
    for coll in bpy.data.collections:
        if coll.name[0].isdigit() and ":" in coll.name:
            if "2:" in coll.name and "insertions" in coll.name.lower():
                print(f"PIPELINE_LOG: Skipping {coll.name}")
                continue
                
            if "regions of human body" in coll.name.lower():
                print(f"PIPELINE_LOG: Skipping {coll.name}")
                continue
                
            clean_name = coll.name.split(":", 1)[-1].strip()
            safe_name = sanitize_filename(clean_name)
            filename = f"{safe_name}.json"
            json_path = os.path.join(OUTPUT_JSON_DIR, filename)

            if os.path.exists(json_path):
                print(f"PIPELINE_LOG: Skipping existing {filename}")
                continue

            print(f"PIPELINE_LOG: Scanning {coll.name}")
            prev_tree = existing_data.get(filename)
            system_graph, _ = build_graph(coll, clean_name, prev_tree)
            
            system_graph = flatten_wrapper_folders(system_graph)
            
            with open(json_path, 'w') as f:
                json.dump(system_graph, f, indent=2)
                
    print("PIPELINE_LOG: Extractor finished")

if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        import traceback
        traceback.print_exc()
        sys.exit(1)
