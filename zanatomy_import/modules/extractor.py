import bpy
import json
import os
import mathutils
import sys

# Get configuration from environment variables set by orchestrator
OUTPUT_JSON_DIR = os.getenv("PIPELINE_OUTPUT_JSON_DIR")
OUTPUT_GLB_DIR = os.getenv("PIPELINE_OUTPUT_GLB_DIR")

os.makedirs(OUTPUT_JSON_DIR, exist_ok=True)
os.makedirs(OUTPUT_GLB_DIR, exist_ok=True)

# For Stage 1, let's just do a small subset to verify
SYSTEMS_TO_EXPORT = [
    "5: Cardiovascular system",  
]

def sanitize_filename(name):
    return "".join(c if c.isalnum() or c in " _-" else "_" for c in name).strip()

def get_bounds(obj):
    try:
        local_bbox_center = 0.125 * sum((mathutils.Vector(b) for b in obj.bound_box), mathutils.Vector())
        global_center = obj.matrix_world @ local_bbox_center
        max_radius = 0.0
        for b in obj.bound_box:
            global_corner = obj.matrix_world @ mathutils.Vector(b)
            dist = (global_corner - global_center).length
            if dist > max_radius:
                max_radius = dist
        return [global_center.x, global_center.y, global_center.z], max_radius
    except Exception:
        return [0, 0, 0], 0.1

def process_object_hierarchy(obj, current_fs_path, current_web_path, depsgraph):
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
        
    safe_obj_name = sanitize_filename(clean_name)
    
    node = {
        "id": obj.name,
        "name": clean_name,
        "type": "folder" if is_folder else "mesh",
        "children": []
    }
    
    if not is_folder:
        eval_obj = obj.evaluated_get(depsgraph)
        eval_mesh = eval_obj.to_mesh()
        
        node["poly_count"] = len(eval_mesh.polygons)
        node["vert_count"] = len(eval_mesh.vertices)
        
        glb_filename = f"{safe_obj_name}.glb"
        node["file_path"] = f"{current_web_path}/{glb_filename}"
        
        center, radius = get_bounds(obj)
        node["center"] = center
        node["radius"] = radius
        
        out_path = os.path.join(current_fs_path, glb_filename)
        os.makedirs(current_fs_path, exist_ok=True)
        
        # Simple extraction logic with baked transforms
        if not os.path.exists(out_path): 
            safe_mesh = eval_mesh.copy()
            safe_mesh.transform(obj.matrix_world)
            temp_obj = bpy.data.objects.new(obj.name + "_baked", safe_mesh)
            bpy.context.collection.objects.link(temp_obj)
            
            bpy.ops.object.select_all(action='DESELECT')
            temp_obj.select_set(True)
            bpy.context.view_layer.objects.active = temp_obj
            
            # Export raw uncompressed glb
            bpy.ops.export_scene.gltf(
                filepath=out_path, 
                export_format='GLB', 
                use_selection=True, 
                export_apply=True
            )
            bpy.data.objects.remove(temp_obj, do_unlink=True)
            bpy.data.meshes.remove(safe_mesh, do_unlink=True)
            
        eval_obj.to_mesh_clear()
        
    for child in obj.children:
        child_node = process_object_hierarchy(child, current_fs_path, current_web_path, depsgraph)
        if child_node:
            node["children"].append(child_node)
            
    if is_folder and not node["children"]:
        return None
        
    return node

def build_graph(collection, current_fs_path, current_web_path, depsgraph):
    clean_coll_name = collection.name.split(":", 1)[-1].strip() if ":" in collection.name else collection.name
    safe_coll_name = sanitize_filename(clean_coll_name)
    
    new_fs_path = os.path.join(current_fs_path, safe_coll_name)
    new_web_path = f"{current_web_path}/{safe_coll_name}" if current_web_path else safe_coll_name
    
    node = {
        "id": collection.name,
        "name": clean_coll_name,
        "type": "collection",
        "children": []
    }
    
    for child_coll in collection.children:
        if child_coll.hide_viewport or child_coll.name.endswith('.j') or child_coll.name.endswith('.g'):
            continue
        child_node = build_graph(child_coll, new_fs_path, new_web_path, depsgraph)
        if child_node and child_node["children"]:
            node["children"].append(child_node)
            
    for obj in collection.objects:
        if obj.parent is not None and obj.parent.name in collection.objects:
            continue
            
        child_node = process_object_hierarchy(obj, new_fs_path, new_web_path, depsgraph)
        if child_node:
            node["children"].append(child_node)
            
    return node

def main():
    print("PIPELINE_LOG: Extractor started inside Blender")
    depsgraph = bpy.context.evaluated_depsgraph_get()
    
    for coll_name in SYSTEMS_TO_EXPORT:
        target_coll = bpy.data.collections.get(coll_name)
        if target_coll:
            print(f"PIPELINE_LOG: Processing {coll_name}")
            system_graph = build_graph(target_coll, OUTPUT_GLB_DIR, "models", depsgraph)
            clean_name = coll_name.split(":", 1)[-1].strip() if ":" in coll_name else coll_name
            json_path = os.path.join(OUTPUT_JSON_DIR, f"{sanitize_filename(clean_name)}.json")
            with open(json_path, 'w') as f:
                json.dump(system_graph, f, indent=2)
                
    print("PIPELINE_LOG: Extractor finished")

if __name__ == "__main__":
    main()
