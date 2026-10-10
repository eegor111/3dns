import bpy
import json
import os
import sys
import mathutils
import re

OUTPUT_JSON_DIR = os.getenv("PIPELINE_OUTPUT_JSON_DIR")
os.makedirs(OUTPUT_JSON_DIR, exist_ok=True)

# Load existing JSON files into memory to preserve state (like 'chunk' flags)
existing_data = {}
for f in os.listdir(OUTPUT_JSON_DIR):
    if f.endswith(".json"):
        filepath = os.path.join(OUTPUT_JSON_DIR, f)
        try:
            with open(filepath, 'r') as json_f:
                data = json.load(json_f)
                existing_data[f] = data
        except Exception:
            pass
        os.remove(filepath)

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if ROOT_DIR not in sys.path: sys.path.append(ROOT_DIR)
from modules.utils import sanitize_filename

def find_node_in_tree(tree, target_id):
    if tree.get("id") == target_id:
        return tree
    for child in tree.get("children", []):
        res = find_node_in_tree(child, target_id)
        if res:
            return res
    return None

def merge_bounding_spheres(spheres):
    if not spheres:
        return mathutils.Vector((0.0, 0.0, 0.0)), 0.0
    
    min_pt = mathutils.Vector((float('inf'), float('inf'), float('inf')))
    max_pt = mathutils.Vector((float('-inf'), float('-inf'), float('-inf')))
    
    for c, r in spheres:
        min_pt.x = min(min_pt.x, c.x - r)
        min_pt.y = min(min_pt.y, c.y - r)
        min_pt.z = min(min_pt.z, c.z - r)
        max_pt.x = max(max_pt.x, c.x + r)
        max_pt.y = max(max_pt.y, c.y + r)
        max_pt.z = max(max_pt.z, c.z + r)
        
    center = (min_pt + max_pt) / 2.0
    radius = (max_pt - min_pt).length / 2.0
    return center, radius

def process_object_hierarchy(obj, prev_tree=None):
    is_folder = False
    
    if obj.type not in ['MESH', 'CURVE']:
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
        
    chunk_val = "core"
    if prev_tree:
        old_node = find_node_in_tree(prev_tree, obj.name)
        if old_node and "chunk" in old_node:
            chunk_val = old_node["chunk"]
        
    node = {
        "id": obj.name,
        "name": clean_name,
        "type": "folder" if is_folder else "mesh",
        "chunk": chunk_val,
        "children": []
    }
    
    my_spheres = []
    
    if not is_folder and obj.type == 'MESH':
        node["poly_count"] = len(obj.data.polygons)
        node["vert_count"] = len(obj.data.vertices)
        
        # Calculate bounding sphere
        bbox_world = [obj.matrix_world @ mathutils.Vector(corner) for corner in obj.bound_box]
        center = sum(bbox_world, mathutils.Vector()) / 8.0
        radius = max((v - center).length for v in bbox_world)
        my_spheres.append((center, radius))
        
    elif not is_folder and obj.type == 'CURVE':
        node["poly_count"] = 0
        node["vert_count"] = 0
        
    children_nodes = []
    child_spheres = []
    
    for child in obj.children:
        child_node = process_object_hierarchy(child, prev_tree)
        if child_node:
            children_nodes.append(child_node)
            child_spheres.append((
                mathutils.Vector(child_node["center"]),
                child_node["radius"]
            ))
            
    if is_folder and not children_nodes:
        return None
        
    node["children"] = children_nodes
    
    all_spheres = my_spheres + child_spheres
    final_center, final_radius = merge_bounding_spheres(all_spheres)
    
    node["center"] = [round(final_center.x, 5), round(final_center.y, 5), round(final_center.z, 5)]
    node["radius"] = round(final_radius, 5)
        
    return node

def build_graph(collection, prev_tree=None):
    clean_coll_name = collection.name.split(":", 1)[-1].strip() if ":" in collection.name else collection.name
    clean_coll_name = clean_coll_name.replace("&", "and")
    
    chunk_val = "core"
    if prev_tree:
        old_node = find_node_in_tree(prev_tree, collection.name)
        if old_node and "chunk" in old_node:
            chunk_val = old_node["chunk"]
            
    node = {
        "id": collection.name,
        "name": clean_coll_name,
        "type": "collection",
        "chunk": chunk_val,
        "children": []
    }
    
    children_nodes = []
    child_spheres = []
    
    for child_coll in collection.children:
        if child_coll.hide_viewport or child_coll.name.endswith('.j') or child_coll.name.endswith('.g'):
            continue
        child_node = build_graph(child_coll, prev_tree)
        if child_node and child_node["children"]:
            children_nodes.append(child_node)
            child_spheres.append((
                mathutils.Vector(child_node["center"]),
                child_node["radius"]
            ))
            
    for obj in collection.objects:
        if obj.parent is not None and obj.parent.name in collection.objects:
            continue
            
        child_node = process_object_hierarchy(obj, prev_tree)
        if child_node:
            children_nodes.append(child_node)
            child_spheres.append((
                mathutils.Vector(child_node["center"]),
                child_node["radius"]
            ))
            
    node["children"] = children_nodes
    
    final_center, final_radius = merge_bounding_spheres(child_spheres)
    node["center"] = [round(final_center.x, 5), round(final_center.y, 5), round(final_center.z, 5)]
    node["radius"] = round(final_radius, 5)
            
    return node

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
                
            print(f"PIPELINE_LOG: Scanning {coll.name}")
            clean_name = coll.name.split(":", 1)[-1].strip()
            safe_name = sanitize_filename(clean_name)
            filename = f"{safe_name}.json"
            
            prev_tree = existing_data.get(filename)
            system_graph = build_graph(coll, prev_tree)
            
            system_graph = flatten_wrapper_folders(system_graph)
            
            json_path = os.path.join(OUTPUT_JSON_DIR, filename)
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
