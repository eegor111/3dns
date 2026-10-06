import bpy
import json
import os
import sys
import logging
import contextlib

# --- CONFIGURATION ---
SOURCE_BLEND_FILE = r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend"
OUTPUT_JSON_DIR = r"C:\repos\3dns\.engine-data\data\systems"
OUTPUT_GLB_DIR = r"C:\repos\3dns\public\models"
LOG_FILE = r"C:\repos\3dns\data_pipeline\logs\monolithic_exporter.log"

os.makedirs(OUTPUT_JSON_DIR, exist_ok=True)
os.makedirs(OUTPUT_GLB_DIR, exist_ok=True)
os.makedirs(os.path.dirname(LOG_FILE), exist_ok=True)
logging.basicConfig(filename=LOG_FILE, filemode='w', level=logging.INFO, format='%(message)s')

def sanitize_filename(name):
    return "".join(c if c.isalnum() or c in " _-" else "_" for c in name).strip()

def build_object_tree(obj, exported_objects):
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
        
    clean_name = obj.name.split(":", 1)[-1].strip() if ":" in obj.name else obj.name
    if clean_name.endswith('.g') or clean_name.endswith('.j'):
        clean_name = clean_name[:-2]
        
    node = {
        "id": obj.name,
        "name": clean_name,
        "type": "folder" if is_folder else "mesh",
        "children": []
    }
    
    # Recurse into children
    for child in obj.children:
        child_node = build_object_tree(child, exported_objects)
        if child_node:
            node["children"].append(child_node)
            
    # Discard dead branches: if it's a folder but has no valid children inside it, throw it away
    if is_folder and not node["children"]:
        return None
        
    # If it's a mesh but wasn't exported (e.g. because it was filtered out by traverse_select), turn it into a folder
    if not is_folder and obj.name not in exported_objects:
        if not node["children"]:
            return None
        node["type"] = "folder"
        
    return node

def build_hierarchy(collection, exported_objects):
    clean_coll_name = collection.name.split(":", 1)[-1].strip() if ":" in collection.name else collection.name
    
    node = {
        "id": collection.name,
        "name": clean_coll_name,
        "type": "collection",
        "children": []
    }
    
    # Process nested sub-collections
    for child_coll in collection.children:
        if child_coll.hide_viewport or child_coll.name.endswith('.j') or child_coll.name.endswith('.g'):
            continue
        child_node = build_hierarchy(child_coll, exported_objects)
        if child_node and child_node["children"]:
            node["children"].append(child_node)
            
    # Process root objects in this collection
    for obj in collection.objects:
        # Only process objects that have no parent, OR their parent is in another collection!
        if obj.parent is not None and obj.parent.name in collection.objects:
            continue
            
        child_node = build_object_tree(obj, exported_objects)
        if child_node:
            node["children"].append(child_node)
            
    return node

def decimate_and_export(collection_name, progress_var, status_var, root):
    status_var.set(f"Extracting {collection_name}...")
    root.update()
    
    # 1. Clear selection
    bpy.ops.object.select_all(action='DESELECT')
    
    target_coll = bpy.data.collections.get(collection_name)
    if not target_coll:
        logging.error(f"Collection not found: {collection_name}")
        return

    # 2. Select all objects in the collection and apply Decimation safely
    objects_to_export = []
    exported_names = set()
    
    def traverse_select(coll):
        for obj in coll.objects:
            # Skip hidden objects or placeholder/merged models ending in .g or .j
            if obj.hide_viewport or obj.hide_get() or obj.name.endswith('.g') or obj.name.endswith('.j'):
                continue
                
            if obj.type in ('MESH', 'CURVE'):
                obj.select_set(True)
                objects_to_export.append(obj)
                exported_names.add(obj.name)
                
                # Also ensure parents (Empties) are added to the exported list AND selected in Blender
                # so the GLTF exporter doesn't flatten the scene graph!
                parent = obj.parent
                while parent:
                    exported_names.add(parent.name)
                    try:
                        parent.select_set(True)  # <-- CRITICAL FIX: Select the Empty!
                    except:
                        pass
                    parent = parent.parent
                    
                bpy.context.view_layer.objects.active = obj
                
                # Only decimate MESH objects (CURVES are mathematical paths and don't have vertices in the same way)
                if obj.type == 'MESH':
                    verts = len(obj.data.vertices)
                    safe_ratio = 1.0
                    if verts > 50000: safe_ratio = 0.05
                    elif verts > 10000: safe_ratio = 0.15
                    elif verts > 3000: safe_ratio = 0.40
                    elif verts > 1000: safe_ratio = 0.80
                    
                    if safe_ratio < 1.0:
                        dec = obj.modifiers.new(name="AutoDecimate", type='DECIMATE')
                        dec.ratio = safe_ratio

        for child in coll.children:
            if not (child.hide_viewport or child.name.endswith('.j') or child.name.endswith('.g')):
                traverse_select(child)

    traverse_select(target_coll)
    
    if not objects_to_export:
        return

    # 3. Build JSON Hierarchy using the precise list of exported names (including Empty folders)
    system_graph = build_hierarchy(target_coll, exported_names)
    clean_name = collection_name.split(":", 1)[-1].strip() if ":" in collection_name else collection_name
    safe_name = sanitize_filename(clean_name)
    
    json_path = os.path.join(OUTPUT_JSON_DIR, f"{safe_name}.json")
    if os.path.exists(json_path):
        try: os.remove(json_path)
        except: pass
        
    with open(json_path, 'w') as f:
        json.dump(system_graph, f, indent=2)

    # 4. Export as a single Monolithic GLB
    glb_path = os.path.join(OUTPUT_GLB_DIR, f"{safe_name}.glb")
    if os.path.exists(glb_path):
        try: os.remove(glb_path)
        except: pass
        
    status_var.set(f"Compressing {collection_name} (Draco)...")
    root.update()
    
    with open(os.devnull, 'w') as fnull, contextlib.redirect_stdout(fnull), contextlib.redirect_stderr(fnull):
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            export_format='GLB',
            use_selection=True,
            export_apply=True,  # Applies the decimation modifiers!
            export_draco_mesh_compression_enable=True,
            export_draco_mesh_compression_level=6
        )
        
    # Clean up modifiers so we don't permanently ruin the loaded blender state
    for obj in objects_to_export:
        for mod in obj.modifiers:
            if mod.name == "AutoDecimate":
                obj.modifiers.remove(mod)

def run_cli():
    print("\n" + "="*50)
    print(" Z-Anatomy Monolithic Exporter")
    print("="*50)
    print("\nLoading Z-Anatomy file... (This takes 5-10 seconds)")
    
    try:
        with open(os.devnull, 'w') as fnull, contextlib.redirect_stdout(fnull):
            bpy.ops.wm.open_mainfile(filepath=SOURCE_BLEND_FILE)
    except Exception as e:
        print(f"\n[ERROR] Failed to load Blender file: {e}")
        return

    # Find main systems
    systems = []
    for coll in bpy.data.collections:
        if coll.name[0].isdigit() and ":" in coll.name:
            systems.append(coll.name)
            
    systems.sort()
    
    if not systems:
        print("\n[ERROR] No valid Z-Anatomy systems found in the file.")
        return

    print("\nAvailable Systems:")
    for i, sys_name in enumerate(systems):
        print(f"  [{i + 1}] {sys_name}")
        
    print("\nWhich systems would you like to export?")
    print("Enter the numbers separated by commas (e.g., '1, 4, 5'), or 'q' to quit.")
    
    choice = input("\nYour choice: ").strip()
    
    if choice.lower() == 'q' or not choice:
        print("Aborting.")
        return
        
    selected_indices = []
    for part in choice.split(','):
        part = part.strip()
        if part.isdigit():
            idx = int(part) - 1
            if 0 <= idx < len(systems):
                selected_indices.append(idx)
                
    if not selected_indices:
        print("No valid systems selected. Aborting.")
        return
        
    selected_systems = [systems[i] for i in selected_indices]
    
    print(f"\nStarting export for {len(selected_systems)} system(s)...")
    
    class DummyVar:
        def set(self, val): print(f" -> {val}")
        
    class DummyRoot:
        def update(self): pass

    dummy_progress = DummyVar()
    dummy_status = DummyVar()
    dummy_root = DummyRoot()
    
    for sys_name in selected_systems:
        print(f"\n--- Processing {sys_name} ---")
        try:
            decimate_and_export(sys_name, dummy_progress, dummy_status, dummy_root)
        except Exception as e:
            logging.error(f"Error exporting {sys_name}: {str(e)}")
            print(f"[ERROR] Failed to export {sys_name}: {e}")
            
    print("\n" + "="*50)
    print(" Export Complete! Check the public/models folder.")
    print("="*50 + "\n")

if __name__ == "__main__":
    run_cli()
