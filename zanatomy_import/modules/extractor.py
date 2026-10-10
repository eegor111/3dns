import bpy
import json
import os
import sys

OUTPUT_JSON_DIR = os.getenv("PIPELINE_OUTPUT_JSON_DIR")
os.makedirs(OUTPUT_JSON_DIR, exist_ok=True)

# Clean out old JSON files so skipped collections don't persist
for f in os.listdir(OUTPUT_JSON_DIR):
    if f.endswith(".json"):
        os.remove(os.path.join(OUTPUT_JSON_DIR, f))

def sanitize_filename(name):
    return "".join(c if c.isalnum() or c in " _-" else "_" for c in name).strip()

def process_object_hierarchy(obj):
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
        
    node = {
        "id": obj.name,
        "name": clean_name,
        "type": "folder" if is_folder else "mesh",
        "children": []
    }
    
    if not is_folder and obj.type == 'MESH':
        node["poly_count"] = len(obj.data.polygons)
        node["vert_count"] = len(obj.data.vertices)
    elif not is_folder and obj.type == 'CURVE':
        node["poly_count"] = 0
        node["vert_count"] = 0
        
    for child in obj.children:
        child_node = process_object_hierarchy(child)
        if child_node:
            node["children"].append(child_node)
            
    if is_folder and not node["children"]:
        return None
        
    return node

def build_graph(collection):
    clean_coll_name = collection.name.split(":", 1)[-1].strip() if ":" in collection.name else collection.name
    
    node = {
        "id": collection.name,
        "name": clean_coll_name,
        "type": "collection",
        "children": []
    }
    
    for child_coll in collection.children:
        if child_coll.hide_viewport or child_coll.name.endswith('.j') or child_coll.name.endswith('.g'):
            continue
        child_node = build_graph(child_coll)
        if child_node and child_node["children"]:
            node["children"].append(child_node)
            
    for obj in collection.objects:
        if obj.parent is not None and obj.parent.name in collection.objects:
            continue
            
        child_node = process_object_hierarchy(obj)
        if child_node:
            node["children"].append(child_node)
            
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
            system_graph = build_graph(coll)
            
            clean_name = coll.name.split(":", 1)[-1].strip()
            safe_name = sanitize_filename(clean_name)
            
            json_path = os.path.join(OUTPUT_JSON_DIR, f"{safe_name}.json")
            with open(json_path, 'w') as f:
                json.dump(system_graph, f, indent=2)
                
    print("PIPELINE_LOG: Extractor finished")

if __name__ == "__main__":
    main()
