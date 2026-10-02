import bpy
import json
import os
import mathutils
import sys
import logging

# --- CONFIGURATION ---
SOURCE_BLEND_FILE = r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend"
OUTPUT_JSON = r"C:\repos\3dns\.engine-data\data\blend_hierarchy.json"
RAW_MODELS_DIR = r"C:\repos\3dns\.engine-data\raw_models"
LOG_FILE = r"C:\repos\3dns\data_pipeline\logs\generate_raw.log"

# --- SETUP LOGGING ---
os.makedirs(os.path.dirname(LOG_FILE), exist_ok=True)
logging.basicConfig(filename=LOG_FILE, level=logging.INFO, 
                    format='%(asctime)s - %(levelname)s - %(message)s')

# --- HELPERS ---
def sanitize_filename(name):
    """Removes invalid Windows characters from filenames."""
    return "".join(c if c.isalnum() or c in " _-" else "_" for c in name).strip()

def get_centroid(obj):
    """Calculates the world-space bounding box center of an object."""
    try:
        local_bbox_center = 0.125 * sum((mathutils.Vector(b) for b in obj.bound_box), mathutils.Vector())
        global_bbox_center = obj.matrix_world @ local_bbox_center
        return [global_bbox_center.x, global_bbox_center.y, global_bbox_center.z]
    except Exception:
        return [0, 0, 0]

def print_progress(iteration, total, status_text=""):
    """Prints a single-line progress bar in the terminal (prevents scrolling)."""
    length = 40
    percent = ("{0:.1f}").format(100 * (iteration / float(total)))
    filled_length = int(length * iteration // total)
    bar = '█' * filled_length + '-' * (length - filled_length)
    
    # Pad the status text with spaces to overwrite previous longer text
    padded_status = status_text.ljust(40)
    sys.stdout.write(f'\rProgress: |{bar}| {percent}% ({iteration}/{total}) | {padded_status}')
    sys.stdout.flush()

# Global queue to flatten the export process
export_queue = []

def build_graph_and_queue(collection, current_fs_path, current_web_path, depsgraph):
    """Recursively scans collections, builds the JSON graph, and queues meshes for export."""
    node = {
        "id": collection.name,
        "name": collection.name,
        "type": "collection",
        "children": []
    }
    
    safe_coll_name = sanitize_filename(collection.name)
    new_fs_path = os.path.join(current_fs_path, safe_coll_name)
    new_web_path = f"{current_web_path}/{safe_coll_name}" if current_web_path else safe_coll_name
    
    # Process child collections
    for child_coll in collection.children:
        if child_coll.hide_viewport or child_coll.name.endswith('.j') or child_coll.name.endswith('.g'):
            continue
        node["children"].append(build_graph_and_queue(child_coll, new_fs_path, new_web_path, depsgraph))
        
    # Process meshes
    for obj in collection.objects:
        if obj.hide_viewport or obj.hide_get() or obj.name.endswith('.j') or obj.name.endswith('.g'):
            continue
            
        if obj.type == 'MESH':
            eval_obj = obj.evaluated_get(depsgraph)
            eval_mesh = eval_obj.to_mesh()
            
            poly_count = len(eval_mesh.polygons)
            vert_count = len(eval_mesh.vertices)
            
            safe_obj_name = sanitize_filename(obj.name)
            glb_filename = f"{safe_obj_name}.glb"
            
            # Record web-friendly path for React
            web_file_path = f"{new_web_path}/{glb_filename}"
            
            obj_node = {
                "id": obj.name,
                "name": obj.name,
                "type": "mesh",
                "poly_count": poly_count,
                "vert_count": vert_count,
                "center": get_centroid(obj),
                "file_path": web_file_path
            }
            node["children"].append(obj_node)
            
            # Add to the physical export queue
            export_queue.append({
                "obj_name": obj.name,
                "fs_folder_path": new_fs_path,
                "glb_filename": glb_filename
            })
            
            eval_obj.to_mesh_clear()
            
    return node


def main():
    print("Initializing Data Pipeline: Raw Extractor...")
    logging.info("--- STARTED GENERATE_RAW ---")
    
    if not os.path.exists(SOURCE_BLEND_FILE):
        print(f"Error: Source file not found: {SOURCE_BLEND_FILE}")
        logging.error(f"Source file not found: {SOURCE_BLEND_FILE}")
        return

    sys.stdout.write("Loading Startup.blend (this may take a minute)...\r")
    sys.stdout.flush()
    bpy.ops.wm.open_mainfile(filepath=SOURCE_BLEND_FILE)
    logging.info("Loaded master blend file.")

    depsgraph = bpy.context.evaluated_depsgraph_get()
    master_collection = bpy.context.scene.collection
    
    sys.stdout.write("Scanning Hierarchy & Building JSON Graph...       \r")
    sys.stdout.flush()
    
    # Build the graph starting from the RAW_MODELS_DIR
    graph = build_graph_and_queue(master_collection, RAW_MODELS_DIR, "raw_models", depsgraph)
    
    # Save JSON Graph
    os.makedirs(os.path.dirname(OUTPUT_JSON), exist_ok=True)
    with open(OUTPUT_JSON, 'w') as f:
        json.dump(graph, f, indent=2)
    logging.info(f"Saved JSON Graph to {OUTPUT_JSON}")

    total_files = len(export_queue)
    logging.info(f"Total meshes to export: {total_files}")
    
    print(f"\nFound {total_files} models. Starting GLB Extraction...")
    
    # Loop through the export queue
    success_count = 0
    fail_count = 0
    
    for i, item in enumerate(export_queue, 1):
        obj_name = item["obj_name"]
        folder_path = item["fs_folder_path"]
        glb_filename = item["glb_filename"]
        out_path = os.path.join(folder_path, glb_filename)
        
        # Update Terminal (Carriage return prevents scrolling)
        print_progress(i, total_files, f"Exporting: {obj_name[:20]}")
        logging.info(f"Processing [{i}/{total_files}]: {obj_name}")
        
        # Auto-generate the nested folders on disk
        os.makedirs(folder_path, exist_ok=True)
        
        obj = bpy.data.objects.get(obj_name)
        if not obj:
            logging.error(f"Object {obj_name} not found in scene.")
            fail_count += 1
            continue
            
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        
        try:
            bpy.ops.export_scene.gltf(
                filepath=out_path,
                export_format='GLB',
                use_selection=True,
                export_draco_mesh_compression_enable=True,
                export_draco_mesh_compression_level=6,
                export_apply=True
            )
            logging.info(f"Success: Saved to {out_path}")
            success_count += 1
        except Exception as e:
            logging.error(f"Failed to export {obj_name}: {str(e)}")
            fail_count += 1

    print_progress(total_files, total_files, "Complete!")
    
    # Terminal Summary Report
    print("\n")
    print("==================================================")
    print("             RAW EXTRACTION SUMMARY               ")
    print("==================================================")
    print(f"  Total Models Found    : {total_files}")
    print(f"  Successfully Exported : {success_count}")
    print(f"  Failed Exports        : {fail_count}")
    print("--------------------------------------------------")
    print(f"  JSON Graph Location   : {OUTPUT_JSON}")
    print(f"  Detailed Log Location : {LOG_FILE}")
    print("==================================================\n")
    
    logging.info(f"Summary - Total: {total_files}, Success: {success_count}, Fail: {fail_count}")
    logging.info("--- FINISHED GENERATE_RAW ---")

if __name__ == "__main__":
    main()
