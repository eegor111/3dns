import bpy
import json
import os

REQUEST_FILE = r"C:\repos\3dns\public\data\export_request.json"
MANIFEST_FILE = r"C:\repos\3dns\public\data\export_manifest.json"
PREVIEW_DIR = r"C:\repos\3dns\public\preview"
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
        print(f"Error: Could not find export request file at {REQUEST_FILE}")
        print("Please use the React Data Pipeline Engine to generate an export request.")
        return

    with open(REQUEST_FILE, 'r') as f:
        try:
            request_data = json.load(f)
            # Expecting a list of object names: ["optic_nerve", "frontal_bone", ...]
            objects_to_export = request_data.get('objects', [])
        except Exception as e:
            print(f"Error reading {REQUEST_FILE}: {e}")
            return

    if not objects_to_export:
        print("Export request is empty. Nothing to export.")
        return

    print(f"Loading source file: {SOURCE_BLEND_FILE}")
    bpy.ops.wm.open_mainfile(filepath=SOURCE_BLEND_FILE)
    
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    
    exported_objects = []
    
    for obj_name in objects_to_export:
        print(f"--- Exporting {obj_name} ---")
        obj = bpy.data.objects.get(obj_name)
        
        if not obj:
            print(f"Warning: Object '{obj_name}' not found in blender file. Skipping.")
            continue
            
        if obj.type != 'MESH':
            print(f"Warning: Object '{obj_name}' is not a MESH. Skipping.")
            continue
            
        # Select ONLY this object
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        
        # Export to preview folder
        glb_filename = f"{obj_name.replace(' ', '_').replace(':', '')}.glb"
        glb_filepath = os.path.join(PREVIEW_DIR, glb_filename)
        
        try:
            setup_draco_export(glb_filepath)
            print(f"Successfully exported {glb_filepath}")
            exported_objects.append(obj_name)
        except Exception as e:
            print(f"Failed to export {obj_name}: {e}")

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
        
    print(f"\nExport run complete! Updated manifest at {MANIFEST_FILE}")

if __name__ == "__main__":
    main()
