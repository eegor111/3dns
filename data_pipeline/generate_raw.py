import bpy
import json
import os
import mathutils
import sys
import logging
import time
import contextlib

# --- CONFIGURATION ---
SOURCE_BLEND_FILE = r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend"
OUTPUT_JSON = r"C:\repos\3dns\.engine-data\data\blend_hierarchy.json"
RAW_MODELS_DIR = r"C:\repos\3dns\.engine-data\raw_models"
LOG_FILE = r"C:\repos\3dns\data_pipeline\logs\generate_raw.log"

SYSTEMS_TO_EXPORT = [
    # --- ALREADY PROCESSED ---
    # "1: Skeletal system",
    # "7: Nervous system & Sense organs",
    # "8: Visceral systems",
    
    # --- UP NEXT (Uncomment the one you want to process) ---
    # "4: Muscular system",        # Visually spectacular, pairs well with skeleton
    "5: Cardiovascular system",  # Arteries, veins, heart. Extremely dense tube network
    # "2: Articular system",       # Ligaments, joints, cartilage
    # "6: Lymphatic system",       # Lymph nodes, spleen, thymus, vessels
    # "9: Integumentary system"    # Skin, fat layer, fascia (Warning: obscures everything underneath)
]

os.makedirs(os.path.dirname(LOG_FILE), exist_ok=True)
logging.basicConfig(filename=LOG_FILE, filemode='w', level=logging.INFO, 
                    format='%(asctime)s - %(levelname)s - %(message)s')

def sanitize_filename(name):
    return "".join(c if c.isalnum() or c in " _-" else "_" for c in name).strip()

def get_bounds(obj):
    try:
        # Calculate local center
        local_bbox_center = 0.125 * sum((mathutils.Vector(b) for b in obj.bound_box), mathutils.Vector())
        # Convert to global center
        global_center = obj.matrix_world @ local_bbox_center
        
        # Calculate radius (max distance from center to any bounding box corner)
        max_radius = 0.0
        for b in obj.bound_box:
            global_corner = obj.matrix_world @ mathutils.Vector(b)
            dist = (global_corner - global_center).length
            if dist > max_radius:
                max_radius = dist
                
        return [global_center.x, global_center.y, global_center.z], max_radius
    except Exception:
        return [0, 0, 0], 0.1

export_queue = []

def process_object_hierarchy(obj, current_fs_path, current_web_path, depsgraph):
    # Determine if this object should act as a structural folder or a real 3D mesh
    is_folder = False
    
    if obj.type not in ['MESH', 'CURVE']:
        is_folder = True
    elif obj.name.endswith('.g') or obj.name.endswith('.j'):
        is_folder = True
    elif obj.hide_viewport or obj.hide_get():
        # If an actual mesh is hidden, we skip exporting it, but we MUST treat it as a folder 
        # so we can still traverse down to its children (which might be visible)
        is_folder = True
        
    # Clean the name for the UI
    clean_name = obj.name
    if ":" in clean_name:
        clean_name = clean_name.split(":", 1)[-1].strip()
    if clean_name.endswith('.g') or clean_name.endswith('.j'):
        clean_name = clean_name[:-2]
        
    safe_obj_name = sanitize_filename(clean_name)
    
    node = {
        "id": obj.name, # Keep original ID for exact blender lookups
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
        
        export_queue.append({
            "obj_name": obj.name,
            "fs_folder_path": current_fs_path,
            "glb_filename": glb_filename
        })
        eval_obj.to_mesh_clear()
        
    # Recurse into children
    for child in obj.children:
        child_node = process_object_hierarchy(child, current_fs_path, current_web_path, depsgraph)
        if child_node:
            node["children"].append(child_node)
            
    # Discard dead branches: if it's a folder but has no valid children inside it, throw it away
    if is_folder and not node["children"]:
        return None
        
    return node

def build_graph_and_queue(collection, current_fs_path, current_web_path, depsgraph):
    # Remove prefix
    clean_coll_name = collection.name
    if ":" in clean_coll_name:
        clean_coll_name = clean_coll_name.split(":", 1)[-1].strip()
        
    safe_coll_name = sanitize_filename(clean_coll_name)
    new_fs_path = os.path.join(current_fs_path, safe_coll_name)
    new_web_path = f"{current_web_path}/{safe_coll_name}" if current_web_path else safe_coll_name
    
    node = {
        "id": collection.name,
        "name": clean_coll_name,
        "type": "collection",
        "children": []
    }
    
    logging.info(f"Processing Collection: {collection.name}")
    logging.info(f" - Contains {len(collection.children)} sub-collections and {len(collection.objects)} objects.")
    
    # Process nested Collections
    for child_coll in collection.children:
        if child_coll.hide_viewport or child_coll.name.endswith('.j') or child_coll.name.endswith('.g'):
            logging.info(f"   Skipping child collection: {child_coll.name} (Hidden: {child_coll.hide_viewport})")
            continue
        child_node = build_graph_and_queue(child_coll, new_fs_path, new_web_path, depsgraph)
        if child_node and child_node["children"]:
            node["children"].append(child_node)
            
    # Process Root Objects
    for obj in collection.objects:
        if obj.parent is not None and obj.parent.name in collection.objects:
            # We don't log this because it's standard parenting bypass, but let's log if it's the root Empty
            continue
            
        logging.info(f"   Found Root Object: {obj.name} (Type: {obj.type}, Parent: {obj.parent.name if obj.parent else 'None'})")
        child_node = process_object_hierarchy(obj, new_fs_path, new_web_path, depsgraph)
        
        if child_node:
            node["children"].append(child_node)
        else:
            logging.info(f"   -> process_object_hierarchy returned None for {obj.name}")
            
    return node

def rebuild_queue_from_json(node, current_fs_path):
    if node["type"] == "mesh":
        export_queue.append({
            "obj_name": node["id"],
            "fs_folder_path": current_fs_path,
            "glb_filename": f"{sanitize_filename(node['id'])}.glb"
        })
    else:
        new_fs_path = os.path.join(current_fs_path, sanitize_filename(node['name'])) if node["type"] == "collection" else current_fs_path
        for child in node.get("children", []):
            rebuild_queue_from_json(child, new_fs_path)

def main():
    start_time = time.time()
    print("\nInitializing Data Pipeline: Raw Extractor...")
    logging.info("--- STARTED GENERATE_RAW ---")
    
    batch_limit = 10
    if "--" in sys.argv:
        argv = sys.argv[sys.argv.index("--") + 1:]
        if argv and argv[0].isdigit():
            batch_limit = int(argv[0])
            
    print(f"Batch limit set to: {batch_limit} files per run (0 means infinite).")
    
    global export_queue
    loaded_from_json = False
    
    # --- 1. BUILD OR LOAD HIERARCHY ---
    OUTPUT_DIR = r"C:\repos\3dns\.engine-data\data\systems"
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    
    # Check if we already have the nervous system json (or whichever ones are in SYSTEMS_TO_EXPORT)
    # to avoid reloading the huge blend file if we are just continuing an interrupted export.
    needs_blend_scan = False
    for coll_name in SYSTEMS_TO_EXPORT:
        clean_name = coll_name.split(":", 1)[-1].strip() if ":" in coll_name else coll_name
        json_path = os.path.join(OUTPUT_DIR, f"{sanitize_filename(clean_name)}.json")
        if not os.path.exists(json_path):
            needs_blend_scan = True
            break
            
    if not needs_blend_scan:
        print("Found existing hierarchy JSONs. Rebuilding queue instantly...")
        for coll_name in SYSTEMS_TO_EXPORT:
            clean_name = coll_name.split(":", 1)[-1].strip() if ":" in coll_name else coll_name
            json_path = os.path.join(OUTPUT_DIR, f"{sanitize_filename(clean_name)}.json")
            with open(json_path, 'r') as f:
                graph = json.load(f)
            rebuild_queue_from_json(graph, RAW_MODELS_DIR)
        loaded_from_json = True
    else:
        print("Scanning heavy blend file to build new hierarchy JSON...")
        if not os.path.exists(SOURCE_BLEND_FILE):
            print(f"Error: Source file not found: {SOURCE_BLEND_FILE}")
            return
        
        with open(os.devnull, 'w') as fnull, contextlib.redirect_stdout(fnull):
            bpy.ops.wm.open_mainfile(filepath=SOURCE_BLEND_FILE)
        
        depsgraph = bpy.context.evaluated_depsgraph_get()
        
        for coll_name in SYSTEMS_TO_EXPORT:
            target_coll = bpy.data.collections.get(coll_name)
            if target_coll:
                # We pass "models" as the web path so the React app loads the optimized files!
                system_graph = build_graph_and_queue(target_coll, RAW_MODELS_DIR, "models", depsgraph)
                clean_name = coll_name.split(":", 1)[-1].strip() if ":" in coll_name else coll_name
                json_path = os.path.join(OUTPUT_DIR, f"{sanitize_filename(clean_name)}.json")
                with open(json_path, 'w') as f:
                    json.dump(system_graph, f, indent=2)

    # --- 2. FILTER UNEXPORTED FILES ---
    unexported = []
    for item in export_queue:
        out_path = os.path.join(item["fs_folder_path"], item["glb_filename"])
        if not os.path.exists(out_path):
            unexported.append(item)
            
    total_remaining = len(unexported)
    print(f"Found {total_remaining} unexported models remaining in total.")
    
    if batch_limit > 0:
        export_queue = unexported[:batch_limit]
    else:
        export_queue = unexported
        
    files_to_process = len(export_queue)
    
    # --- 3. QUIT IF DONE (BEFORE OPENING BLENDER FILE) ---
    if files_to_process == 0:
        print("Everything is already exported! Delete the JSON or raw .glb files to start over.")
        return
        
    # --- 4. DEFER BLEND FILE LOAD ---
    if loaded_from_json:
        with open(os.devnull, 'w') as fnull, contextlib.redirect_stdout(fnull):
            bpy.ops.wm.open_mainfile(filepath=SOURCE_BLEND_FILE)
        
    print(f"Beginning background export of {files_to_process} files... (Please wait for the summary!)")
    
    success_count = 0
    fail_count = 0
    
    for item in export_queue:
        obj_name = item["obj_name"]
        folder_path = item["fs_folder_path"]
        glb_filename = item["glb_filename"]
        out_path = os.path.join(folder_path, glb_filename)
        
        os.makedirs(folder_path, exist_ok=True)
        
        obj = bpy.data.objects.get(obj_name)
        if not obj:
            logging.error(f"Failed to find object {obj_name}")
            fail_count += 1
            continue
            
        try:
            # --- THE FIX: BAKE THE GLOBAL MATRIX (BULLETPROOF METHOD) ---
            # 1. Extract the evaluated mesh (with modifiers applied)
            depsgraph = bpy.context.evaluated_depsgraph_get()
            eval_obj = obj.evaluated_get(depsgraph)
            eval_mesh = eval_obj.to_mesh()
            
            # 2. Copy the evaluated mesh to strip the strict "depsgraph owned" security flag
            safe_mesh = eval_mesh.copy()
            eval_obj.to_mesh_clear()
            
            # 3. Permanently bake the global world transform directly into the vertex coordinates
            safe_mesh.transform(obj.matrix_world)
            
            # 4. Create a temporary object holding our baked mesh (automatically sits at origin [0,0,0])
            temp_obj = bpy.data.objects.new(obj_name + "_baked", safe_mesh)
            bpy.context.collection.objects.link(temp_obj)
            
            bpy.ops.object.select_all(action='DESELECT')
            temp_obj.select_set(True)
            bpy.context.view_layer.objects.active = temp_obj
            
            # 5. Export only this baked temporary object
            with open(os.devnull, 'w') as fnull, contextlib.redirect_stdout(fnull), contextlib.redirect_stderr(fnull):
                bpy.ops.export_scene.gltf(
                    filepath=out_path, 
                    export_format='GLB', 
                    use_selection=True, 
                    export_draco_mesh_compression_enable=True, 
                    export_draco_mesh_compression_level=6, 
                    export_apply=True
                )
                
            # 6. Clean up temporary data cleanly so we don't leak memory or touch original shared meshes
            bpy.data.objects.remove(temp_obj, do_unlink=True)
            bpy.data.meshes.remove(safe_mesh, do_unlink=True)
            
            success_count += 1
        except Exception as e:
            logging.error(f"Error exporting {obj_name}: {str(e)}")
            fail_count += 1

    end_time = time.time()
    duration = end_time - start_time
    
    print("\n")
    print("==================================================")
    print("             RAW EXTRACTION SUMMARY               ")
    print("==================================================")
    print(f"  Attempted this batch  : {files_to_process}")
    print(f"  Successfully Exported : {success_count}")
    print(f"  Failed Exports        : {fail_count}")
    print(f"  Unexported Remaining  : {total_remaining - success_count}")
    print(f"  Time Taken            : {duration:.2f} seconds")
    print("==================================================\n")

if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"\n[FATAL SCRIPT ERROR] {str(e)}")
        logging.critical(f"Fatal script error: {str(e)}")
