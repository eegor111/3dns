import bpy
import json
import os
import mathutils

OUTPUT_FILE = r"C:\repos\3dns\.engine-data\data\blend_hierarchy.json"
SOURCE_BLEND_FILE = r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend"

def get_centroid(obj):
    """Calculate the world-space bounding box center of an object."""
    try:
        local_bbox_center = 0.125 * sum((mathutils.Vector(b) for b in obj.bound_box), mathutils.Vector())
        global_bbox_center = obj.matrix_world @ local_bbox_center
        return [global_bbox_center.x, global_bbox_center.y, global_bbox_center.z]
    except Exception:
        return [0, 0, 0]

def build_collection_graph(collection, depsgraph=None):
    """Recursively builds the Knowledge Graph JSON from Blender Collections."""
    if depsgraph is None:
        depsgraph = bpy.context.evaluated_depsgraph_get()
    node = {
        "id": collection.name,
        "name": collection.name,
        "type": "collection",
        "children": []
    }
    
    # Process nested child collections
    for child_coll in collection.children:
        if child_coll.hide_viewport or child_coll.name.endswith('.j') or child_coll.name.endswith('.g'):
            continue
        node["children"].append(build_collection_graph(child_coll, depsgraph))
        
    # Process mesh objects in this collection
    for obj in collection.objects:
        if obj.hide_viewport or obj.hide_get() or obj.name.endswith('.j') or obj.name.endswith('.g'):
            continue
            
        if obj.type == 'MESH':
            eval_obj = obj.evaluated_get(depsgraph)
            # Must evaluate the mesh data to get accurate counts if modifiers are present
            eval_mesh = eval_obj.to_mesh()
            
            # Count vertices and polygons
            poly_count = len(eval_mesh.polygons)
            vert_count = len(eval_mesh.vertices)
            
            obj_node = {
                "id": obj.name,
                "name": obj.name,
                "type": "mesh",
                "poly_count": poly_count,
                "vert_count": vert_count,
                "center": get_centroid(obj)
            }
            node["children"].append(obj_node)
            
            # Clean up generated mesh to free memory
            eval_obj.to_mesh_clear()
            
    return node

def count_meshes(node):
    count = 0
    if node["type"] == "mesh":
        return 1
    for child in node.get("children", []):
        count += count_meshes(child)
    return count

def main():
    if not os.path.exists(SOURCE_BLEND_FILE):
        print(f"Error: Could not find source file at {SOURCE_BLEND_FILE}")
        return

    print(f"\n==============================================")
    print(f"  Z-ANATOMY HIERARCHY INSPECTOR")
    print(f"==============================================")

    print(f"Loading source file: {SOURCE_BLEND_FILE}")
    bpy.ops.wm.open_mainfile(filepath=SOURCE_BLEND_FILE)

    print("Building hierarchy graph... (this may take a minute)")
    # Map the master scene collection which contains everything
    master_collection = bpy.context.scene.collection
    graph = build_collection_graph(master_collection)
    
    total_meshes = count_meshes(graph)
    
    os.makedirs(os.path.dirname(OUTPUT_FILE), exist_ok=True)
    with open(OUTPUT_FILE, 'w') as f:
        json.dump(graph, f, indent=2)
        
    print(f"\n==============================================")
    print(f"  INSPECTION COMPLETE")
    print(f"==============================================")
    print(f"  Total Collections mapped")
    print(f"  Total Meshes found: {total_meshes}")
    print(f"  Hierarchy saved to: {OUTPUT_FILE}")
    print(f"==============================================\n")

if __name__ == "__main__":
    main()
