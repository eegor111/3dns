import bpy
import bmesh
import os
import sys
import logging
import mathutils
import time
import contextlib

# --- CONFIGURATION ---
RAW_MODELS_DIR = r"C:\repos\3dns\.engine-data\raw_models"
OUTPUT_DIR = r"C:\repos\3dns\public\models"
LOG_FILE = r"C:\repos\3dns\data_pipeline\logs\auto_decimation.log"
FLAG_FILE = r"C:\repos\3dns\data_pipeline\logs\flagged_models.txt"

# --- SETUP LOGGING ---
os.makedirs(os.path.dirname(LOG_FILE), exist_ok=True)
logging.basicConfig(filename=LOG_FILE, filemode='w', level=logging.INFO, 
                    format='%(asctime)s - %(levelname)s - %(message)s')

def log_flag(message):
    """Writes to a separate file purely for manual review."""
    with open(FLAG_FILE, 'a') as f:
        f.write(message + "\n")

def clear_scene():
    """Deletes all objects, meshes, and materials to prevent memory leaks."""
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete()
    for block in [bpy.data.meshes, bpy.data.materials, bpy.data.images]:
        for item in block:
            block.remove(item)

def get_mesh_metrics(obj, depsgraph):
    """Calculates Surface Area, BBox Length, and Non-Manifold Edges."""
    eval_obj = obj.evaluated_get(depsgraph)
    mesh = eval_obj.to_mesh()
    
    bm = bmesh.new()
    bm.from_mesh(mesh)
    
    area = sum(f.calc_area() for f in bm.faces)
    non_manifold = sum(1 for e in bm.edges if not e.is_manifold)
    
    bm.free()
    eval_obj.to_mesh_clear()
    
    dims = eval_obj.dimensions
    length = max(dims.x, dims.y, dims.z)
    
    return area, length, non_manifold

def process_model(raw_filepath, out_filepath, is_tubular):
    clear_scene()
    
    with open(os.devnull, 'w') as fnull, contextlib.redirect_stdout(fnull), contextlib.redirect_stderr(fnull):
        bpy.ops.import_scene.gltf(filepath=raw_filepath)
        
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH']
    if not meshes:
        # If the GLB has no meshes (e.g., it's a pure line/axis with no faces), 
        # we can't decimate it. Just passthrough the raw file directly.
        os.makedirs(os.path.dirname(out_filepath), exist_ok=True)
        import shutil
        shutil.copy2(raw_filepath, out_filepath)
        return True, "Passthrough (No Mesh / Lines Only)"
        
    obj = meshes[0]
    
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    
    # Force mesh to be unique to this object to prevent "Multi-User" modifier errors
    bpy.ops.object.make_single_user(type='ALL', object=True, obdata=True)
    
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    try:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    except:
        pass 
        
    weld = obj.modifiers.new(name="Weld", type='WELD')
    weld.merge_threshold = 0.0001
    bpy.ops.object.modifier_apply(modifier="Weld")
    
    depsgraph = bpy.context.evaluated_depsgraph_get()
    orig_area, orig_length, orig_nm_edges = get_mesh_metrics(obj, depsgraph)
    
    if orig_area == 0 or orig_length == 0:
        os.makedirs(os.path.dirname(out_filepath), exist_ok=True)
        import shutil
        shutil.copy2(raw_filepath, out_filepath)
        return True, "Passthrough (0 Area / Lines Only)"

    # --- NEW SAFE DECIMATION LOGIC ---
    # Instead of doing complex area math that ruins curves, we base it on the raw file size.
    raw_size_mb = os.path.getsize(raw_filepath) / (1024 * 1024)
    
    if raw_size_mb > 50.0:
        safe_ratio = 0.05   # Massive meshes (100MB+ brain) -> Crush by 95%
    elif raw_size_mb > 10.0:
        safe_ratio = 0.15   # Large meshes -> Crush by 85%
    elif raw_size_mb > 2.0:
        safe_ratio = 0.40   # Medium meshes -> Crush by 60%
    elif raw_size_mb > 0.5:
        safe_ratio = 0.80   # Small meshes -> Crush by 20%
    else:
        safe_ratio = 1.0    # Tiny nerves (<500kb) -> Do not decimate, rely entirely on Draco compression
        
    if safe_ratio < 1.0:
        dec_mod = obj.modifiers.new(name="Decimate", type='DECIMATE')
        dec_mod.ratio = safe_ratio
        bpy.ops.object.modifier_apply(modifier="Decimate")
    
    final_area, final_length, final_nm_edges = get_mesh_metrics(obj, depsgraph)
    
    flag_msg = None
    if final_nm_edges > orig_nm_edges:
        flag_msg = f"TORN SURFACE: {os.path.basename(raw_filepath)} (NM edges {orig_nm_edges} -> {final_nm_edges})"
        log_flag(flag_msg)
        logging.warning(flag_msg)
        
    os.makedirs(os.path.dirname(out_filepath), exist_ok=True)
    temp_filepath = out_filepath.replace('.glb', '_tmp.glb')
    
    with open(os.devnull, 'w') as fnull, contextlib.redirect_stdout(fnull), contextlib.redirect_stderr(fnull):
        bpy.ops.export_scene.gltf(
            filepath=temp_filepath,
            export_format='GLB',
            use_selection=True,
            export_draco_mesh_compression_enable=True,
            export_draco_mesh_compression_level=6
        )
        
    # Atomic save: Only rename it to the final .glb if the export fully completed
    if os.path.exists(out_filepath):
        os.remove(out_filepath)
    os.rename(temp_filepath, out_filepath)
    
    return True, f"Ratio {safe_ratio:.2f}"

def main():
    start_time = time.time()
    print("\nInitializing Data Pipeline: Smart Decimation Processor...")
    logging.info("--- STARTED AUTO_DECIMATION ---")
    
    # --- PARSE BATCH LIMIT ---
    batch_limit = 10
    if "--" in sys.argv:
        argv = sys.argv[sys.argv.index("--") + 1:]
        if argv and argv[0].isdigit():
            batch_limit = int(argv[0])
            
    print(f"Batch limit set to: {batch_limit} files per run (0 means infinite).")
    
    if not os.path.exists(RAW_MODELS_DIR):
        print(f"Error: Raw models directory not found at {RAW_MODELS_DIR}")
        return

    # Build queue of unexported files
    queue = []
    skipped = 0
    
    for root, dirs, files in os.walk(RAW_MODELS_DIR):
        for file in files:
            if file.endswith('.glb'):
                raw_path = os.path.join(root, file)
                rel_path = os.path.relpath(raw_path, RAW_MODELS_DIR)
                out_path = os.path.join(OUTPUT_DIR, rel_path)
                
                if os.path.exists(out_path):
                    skipped += 1
                else:
                    queue.append((raw_path, out_path, rel_path))

    total_remaining = len(queue)
    print(f"Found {total_remaining} un-optimized models remaining.")
    
    # Apply Batch Limit
    if batch_limit > 0:
        queue = queue[:batch_limit]
        
    files_to_process = len(queue)
    
    if files_to_process == 0:
        print("Everything is already processed! The public folder is fully optimized.")
        return
        
    print(f"Beginning background decimation of {files_to_process} files... (Please wait for the summary!)")
    
    success = 0
    failed = 0

    for item in queue:
        raw_path, out_path, rel_path = item
        is_tubular = "nervous" in rel_path.lower() or "cardiovascular" in rel_path.lower()
        
        try:
            ok, msg = process_model(raw_path, out_path, is_tubular)
            if ok:
                success += 1
                logging.info(f"Success [{rel_path}]: {msg}")
            else:
                failed += 1
                logging.error(f"Failed [{rel_path}]: {msg}")
        except Exception as e:
            failed += 1
            logging.error(f"Error [{rel_path}]: {str(e)}")
            
    end_time = time.time()
    duration = end_time - start_time
    
    print("\n")
    print("==================================================")
    print("           DECIMATION PROCESS SUMMARY             ")
    print("==================================================")
    print(f"  Attempted this batch  : {files_to_process}")
    print(f"  Already Optimized     : {skipped} (Skipped)")
    print(f"  Successfully Crushed  : {success}")
    print(f"  Failed Operations     : {failed}")
    print(f"  Unoptimized Remaining : {total_remaining - success}")
    print(f"  Time Taken            : {duration:.2f} seconds")
    print("--------------------------------------------------")
    print(f"  Manual Review Flags   : {FLAG_FILE}")
    print("==================================================\n")

if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"\n[FATAL SCRIPT ERROR] {str(e)}")
        logging.critical(f"Fatal script error: {str(e)}")
