import bpy
import os
import json
import sys

JSON_DIR = os.getenv("PIPELINE_OUTPUT_JSON_DIR")
STAGING_DIR = os.getenv("PIPELINE_STAGING_GLB_DIR")
SELECTED_SYSTEMS = json.loads(os.getenv("PIPELINE_SELECTED_SYSTEMS", "[]"))

def get_mesh_chunks(node, chunks=None):
    if chunks is None:
        chunks = {"core": [], "detail": []}
        
    if node.get("type") == "mesh":
        chunk_type = node.get("chunk", "core")
        if chunk_type not in chunks:
            chunks[chunk_type] = []
        chunks[chunk_type].append(node["id"])
        
    for child in node.get("children", []):
        get_mesh_chunks(child, chunks)
        
    return chunks

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if ROOT_DIR not in sys.path: sys.path.append(ROOT_DIR)
from modules.utils import sanitize_filename

def main():
    print("PIPELINE_LOG: Exporter started inside Blender")
    
    for sys_name in SELECTED_SYSTEMS:
        safe_name = sanitize_filename(sys_name)
        json_path = os.path.join(JSON_DIR, f"{safe_name}.json")
        
        print(f"PIPELINE_LOG: Parsing graph for {sys_name}")
        with open(json_path, 'r') as f:
            system_graph = json.load(f)
            
        chunks = get_mesh_chunks(system_graph)
        
        for chunk_name, mesh_ids in chunks.items():
            if not mesh_ids:
                continue
                
            print(f"PIPELINE_LOG: Selecting {len(mesh_ids)} meshes for {sys_name} ({chunk_name} chunk)")
            
            # Deselect all
            bpy.ops.object.select_all(action='DESELECT')
            
            # Select target meshes
            selected_count = 0
            for obj_id in mesh_ids:
                obj = bpy.data.objects.get(obj_id)
                if obj:
                    # Force visibility by linking to the active collection
                    if obj.name not in bpy.context.collection.objects:
                        bpy.context.collection.objects.link(obj)
                    obj.hide_set(False)
                    obj.hide_viewport = False
                    obj.select_set(True)
                    selected_count += 1
                    
            if selected_count > 0:
                print(f"PIPELINE_LOG: Baking missing colors and Exporting Raw_{safe_name}_{chunk_name}.glb")
                
                # Convert all selected objects (e.g. Curves) to Meshes first so their colors can be baked
                # Need to make sure context is correct for the operator
                for obj in bpy.context.selected_objects:
                    bpy.context.view_layer.objects.active = obj
                bpy.ops.object.convert(target='MESH')
                
                # --- NEW: Color Baking Logic ---
                # To perfectly fulfill the "One Material" rule, we must ensure EVERY mesh has Vertex Colors.
                # If a mesh (like nerves) relies on a solid Material color instead, we bake that color 
                # into a new Vertex Color attribute right before exporting and stripping materials.
                for obj in bpy.context.selected_objects:
                    if obj.type == 'MESH':
                        # Check for existing vertex colors
                        has_vcol = hasattr(obj.data, "color_attributes") and len(obj.data.color_attributes) > 0
                        
                        if not has_vcol and obj.active_material:
                            mat = obj.active_material
                            base_color = (1.0, 1.0, 1.0, 1.0)
                            
                            # Extract the raw color from the material node tree
                            if mat.use_nodes:
                                def get_color(tree):
                                    for node in tree.nodes:
                                        if node.type == 'BSDF_PRINCIPLED':
                                            return list(node.inputs['Base Color'].default_value)
                                        elif node.type == 'RGB':
                                            return list(node.outputs['Color'].default_value)
                                        elif node.type == 'GROUP' and node.node_tree:
                                            c = get_color(node.node_tree)
                                            if c: return c
                                    return None
                                
                                extracted_color = get_color(mat.node_tree)
                                if extracted_color:
                                    base_color = extracted_color
                            else:
                                base_color = list(mat.diffuse_color)
                                if len(base_color) == 3: base_color.append(1.0)
                                
                            # Bake it into the geometry!
                            if hasattr(obj.data, "color_attributes"):
                                color_attr = obj.data.color_attributes.new(
                                    name="COLOR_0",
                                    type='BYTE_COLOR',
                                    domain='CORNER',
                                )
                                for i in range(len(color_attr.data)):
                                    color_attr.data[i].color = base_color

                out_filepath = os.path.join(STAGING_DIR, f"Raw_{safe_name}_{chunk_name}.glb")
                
                # EXPORT GLB
                bpy.ops.export_scene.gltf(
                    filepath=out_filepath,
                    export_format='GLB',
                    use_selection=True,
                    export_apply=True,           # Apply modifiers
                    export_vertex_color='ACTIVE', # Keep vertex colors
                    export_materials='NONE',     # Strip Blender materials
                    export_cameras=False,
                    export_lights=False,
                    export_yup=True
                )
        
        print(f"PIPELINE_LOG: SYSTEM_DONE: {sys_name}")
        
    print("PIPELINE_LOG: Exporter finished")

if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        import traceback
        traceback.print_exc()
        sys.exit(1)

