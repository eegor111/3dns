import bpy
import json
import os

REQUEST_FILE = r"C:\repos\3dns\.engine-data\data\render_request.json"
MANIFEST_FILE = r"C:\repos\3dns\.engine-data\data\render_manifest.json"
PRODUCTION_DIR = r"C:\repos\3dns\public\models\production"
SOURCE_BLEND_FILE = r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend"

def setup_draco_export(filepath):
    """Exports the currently selected objects to GLB with Draco compression."""
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        use_selection=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_apply=True
    )

def main():
    if not os.path.exists(SOURCE_BLEND_FILE):
        print(f"Error: Could not find source file at {SOURCE_BLEND_FILE}")
        return

    if not os.path.exists(REQUEST_FILE):
        print(f"Error: Could not find render request file at {REQUEST_FILE}")
        return

    with open(REQUEST_FILE, 'r') as f:
        try:
            request_data = json.load(f)
            # Expecting: {"objects": [{"name": "optic_nerve", "ratio": 0.5}, ...]}
            objects_to_export = request_data.get('objects', [])
        except Exception as e:
            print(f"Error reading {REQUEST_FILE}: {e}")
            return

    if not objects_to_export:
        print("Render request is empty. Nothing to export.")
        return

    print(f"Loading source file: {SOURCE_BLEND_FILE}")
    bpy.ops.wm.open_mainfile(filepath=SOURCE_BLEND_FILE)
    
    os.makedirs(PRODUCTION_DIR, exist_ok=True)
    
    exported_objects = []
    failed_objects = []
    
    total = len(objects_to_export)
    print(f"\n==============================================")
    print(f"  PRODUCTION EXPORT BATCH: {total} OBJECTS")
    print(f"==============================================\n")
    
    for idx, item in enumerate(objects_to_export, 1):
        obj_name = item.get("name")
        ratio = item.get("ratio", 1.0)
        
        print(f"[{idx}/{total}] Rendering: {obj_name} (Ratio: {ratio})")
        obj = bpy.data.objects.get(obj_name)
        
        if not obj:
            print(f"  └─ Error: Object not found. Skipping.")
            failed_objects.append((obj_name, "Object not found"))
            continue
            
        if obj.type != 'MESH':
            print(f"  └─ Error: Object is not a MESH. Skipping.")
            failed_objects.append((obj_name, "Not a MESH"))
            continue
            
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        
        # Apply decimation modifier if ratio < 1.0
        mod = None
        if ratio < 1.0:
            mod = obj.modifiers.new(name="Decimate", type='DECIMATE')
            mod.ratio = ratio
        
        glb_filename = f"{obj_name.replace(' ', '_').replace(':', '')}.glb"
        glb_filepath = os.path.join(PRODUCTION_DIR, glb_filename)
        
        try:
            setup_draco_export(glb_filepath)
            print(f"  └─ Success: Saved to {glb_filename}")
            exported_objects.append(obj_name)
        except Exception as e:
            print(f"  └─ Failed: {e}")
            failed_objects.append((obj_name, str(e)))
            
        # Clean up modifier so it doesn't affect subsequent steps
        if mod:
            obj.modifiers.remove(mod)

    # Update manifest
    manifest_data = {}
    if os.path.exists(MANIFEST_FILE):
        with open(MANIFEST_FILE, 'r') as f:
            try:
                manifest_data = json.load(f)
            except:
                pass
                
    for obj_name in exported_objects:
        manifest_data[obj_name] = True
        
    os.makedirs(os.path.dirname(MANIFEST_FILE), exist_ok=True)
    with open(MANIFEST_FILE, 'w') as f:
        json.dump(manifest_data, f, indent=2)
        
    print(f"\n==============================================")
    print(f"  PRODUCTION GENERATION COMPLETE")
    print(f"==============================================")
    print(f"  Success: {len(exported_objects)}/{total}")
    print(f"  Failed:  {len(failed_objects)}/{total}")
    
    if failed_objects:
        print("\n  Errors Summary:")
        for name, err in failed_objects:
            print(f"  - {name}: {err}")
    print(f"==============================================\n")

if __name__ == "__main__":
    main()
