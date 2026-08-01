import bpy
import json
import os
import shutil
import mathutils

# --- CONFIGURATION ---
OUTPUT_DIR = r"C:\repos\3dns\public\models"

# Clean output directory before export to avoid stale files
if os.path.exists(OUTPUT_DIR):
    print(f"Cleaning up old exports in {OUTPUT_DIR}...")
    shutil.rmtree(OUTPUT_DIR)
os.makedirs(OUTPUT_DIR)

DECIMATE_RATIO = 0.3

# Define the collections we want to export. 
# Z-Anatomy might have specific names for these. You can update the dictionary values 
# to match the EXACT names of the root collections in the Startup.blend file.
SYSTEMS_TO_EXPORT = {
    "nervous_system": "7: Nervous system & Sense organs",
    "skeletal_system": "1: Skeletal system",
    "internal_organs": "8: Visceral systems",
    "muscular_system": "4: Muscular system",
    "cardiovascular_system": "5: Cardiovascular system",
    "lymphoid_organs": "6: Lymphoid organs"
}

def setup_draco_export(filepath):
    """Exports the currently selected objects to GLB with Draco compression."""
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        use_selection=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_apply=True # Applies modifiers during export just in case
    )

def get_centroid(obj):
    """Calculate the world-space bounding box center of an object."""
    local_bbox_center = 0.125 * sum((mathutils.Vector(b) for b in obj.bound_box), mathutils.Vector())
    global_bbox_center = obj.matrix_world @ local_bbox_center
    return [global_bbox_center.x, global_bbox_center.y, global_bbox_center.z]

def build_collection_graph(collection, system_id):
    """Recursively builds the Knowledge Graph JSON from Blender Collections."""
    node = {
        "id": collection.name.lower().replace(" ", "_"),
        "name": collection.name,
        "children": []
    }
    
    # Process nested child collections
    for child_coll in collection.children:
        node["children"].append(build_collection_graph(child_coll, system_id))
        
    # Process mesh objects in this collection
    for obj in collection.objects:
        if obj.type == 'MESH':
            # 1. Add Decimate Modifier (GLTF exporter will apply it during export)
            # Peripheral nerves are incredibly thin. High decimation destroys them.
            # We use a much gentler ratio for the nervous system.
            current_ratio = 0.7 if system_id == "nervous_system" else DECIMATE_RATIO
            
            mod = obj.modifiers.new(name="Decimate", type='DECIMATE')
            mod.ratio = current_ratio

            # 2. Build JSON node for the mesh
            obj_node = {
                "id": obj.name.lower().replace(" ", "_"),
                "name": obj.name,
                "mesh_ref": obj.name,
                "center": get_centroid(obj)
            }
            node["children"].append(obj_node)
            
    return node

def process_system(system_id, collection_name):
    """Isolates, decimates, builds graph, and exports a single system."""
    print(f"--- Processing {system_id} ---")
    
    target_collection = bpy.data.collections.get(collection_name)
    if not target_collection:
        print(f"Warning: Collection '{collection_name}' not found. Check exact naming.")
        print("Available top-level collections in this file:")
        for coll in bpy.context.scene.collection.children:
            print(f"  - '{coll.name}'")
        return

    # 1. Isolation: Select only the meshes inside the target collection hierarchy
    bpy.ops.object.select_all(action='DESELECT')
    
    def select_recursive(collection):
        for obj in collection.objects:
            if obj.type == 'MESH':
                obj.select_set(True)
        for child in collection.children:
            select_recursive(child)
            
    select_recursive(target_collection)
    
    # 2. Decimation & Graph Extraction
    # The graph builder handles decimation as it traverses the tree to ensure sync
    graph = build_collection_graph(target_collection, system_id)
    
    # 3. Export JSON Knowledge Graph
    json_filepath = os.path.join(OUTPUT_DIR, f"{system_id}_graph.json")
    with open(json_filepath, 'w') as f:
        json.dump(graph, f, indent=2)
    print(f"Saved Knowledge Graph: {json_filepath}")
        
    # 4. Export 3D GLB (Draco Compressed)
    glb_filepath = os.path.join(OUTPUT_DIR, f"{system_id}.glb")
    setup_draco_export(glb_filepath)
    print(f"Saved GLB: {glb_filepath}")

# Hardcoded path to the source Z-Anatomy blend file
SOURCE_BLEND_FILE = r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend"

def main():
    if not os.path.exists(SOURCE_BLEND_FILE):
        print(f"Error: Could not find source file at {SOURCE_BLEND_FILE}")
        return

    print(f"Loading source file: {SOURCE_BLEND_FILE}")
    bpy.ops.wm.open_mainfile(filepath=SOURCE_BLEND_FILE)

    # Process each system
    for system_id, collection_name in SYSTEMS_TO_EXPORT.items():
        process_system(system_id, collection_name)
        
        # CRITICAL: Reload the file to purge RAM and prevent modifying other systems
        print("Reloading file to clear RAM for next system...")
        bpy.ops.wm.open_mainfile(filepath=SOURCE_BLEND_FILE)

if __name__ == "__main__":
    main()
