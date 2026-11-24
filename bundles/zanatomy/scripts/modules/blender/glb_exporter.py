import bpy
import os
import json
import sys
import mathutils

JSON_DIR = os.getenv("PIPELINE_OUTPUT_JSON_DIR")
STAGING_DIR = os.getenv("PIPELINE_STAGING_GLB_DIR")
SELECTED_SYSTEMS = json.loads(os.getenv("PIPELINE_SELECTED_SYSTEMS", "[]"))
SELECTED_CHUNKS = json.loads(os.getenv("PIPELINE_SELECTED_CHUNKS", '["core", "detail"]'))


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
if ROOT_DIR not in sys.path:
    sys.path.append(ROOT_DIR)
from modules.utils import sanitize_filename


PALETTE_FILE = os.path.join(JSON_DIR, "palette.source.json")
PALETTE_MATERIALS = {}
NAME_TO_TAG = {}
if os.path.exists(PALETTE_FILE):
    try:
        with open(PALETTE_FILE, 'r', encoding='utf-8') as pf:
            p_data = json.load(pf)
            PALETTE_MATERIALS = p_data.get("materials", {})
            NAME_TO_TAG = p_data.get("name_to_tag", {})
    except Exception as e:
        print(f"PIPELINE_LOG: Warning loading palette.source.json: {e}")


def tag_and_bake_mesh(obj):
    """
    Stamps corner _tissue_id attribute and bakes palette natural color into COLOR_0.
    Ensures multi-material meshes preserve their accurate per-polygon material tags and colors.
    """
    mesh = obj.data
    if not mesh or len(mesh.polygons) == 0:
        return

    # Extract tag id and natural color for each material slot on this object
    slot_tags = []
    slot_colors = []
    for slot in obj.material_slots:
        if slot.material and slot.material.name in PALETTE_MATERIALS:
            entry = PALETTE_MATERIALS[slot.material.name]
            slot_tags.append(entry["id"])
            slot_colors.append(entry["natural"])
        elif slot.material and slot.material.name in NAME_TO_TAG:
            slot_tags.append(NAME_TO_TAG[slot.material.name])
            slot_colors.append((0.8, 0.8, 0.8, 1.0))
        else:
            slot_tags.append(None)
            slot_colors.append(None)

    # Fallback if no slots or slots have no mapped material
    default_tag = next((t for t in slot_tags if t is not None), 1)
    default_col = next((c for c in slot_colors if c is not None), (0.8, 0.8, 0.8, 1.0))

    # 1. Custom corner attribute _tissue_id
    tag_attr = mesh.attributes.get("_tissue_id")
    if not tag_attr:
        tag_attr = mesh.attributes.new(name="_tissue_id", type='INT', domain='CORNER')

    # 2. Corner BYTE_COLOR attribute COLOR_0
    col_attr = mesh.color_attributes.get("COLOR_0")
    if not col_attr:
        col_attr = mesh.color_attributes.new(name="COLOR_0", type='BYTE_COLOR', domain='CORNER')
    mesh.color_attributes.active_color = col_attr
    mesh.color_attributes.render_color_index = 0

    # Stamp per-polygon material index into corner loops
    for poly in mesh.polygons:
        idx = poly.material_index
        tag = slot_tags[idx] if (idx < len(slot_tags) and slot_tags[idx] is not None) else default_tag
        col = slot_colors[idx] if (idx < len(slot_colors) and slot_colors[idx] is not None) else default_col
        for loop_idx in poly.loop_indices:
            tag_attr.data[loop_idx].value = tag
            col_attr.data[loop_idx].color = col


def main():
    print("PIPELINE_LOG: Exporter started inside Blender")

    # 1. Snapshot world transforms and flatten all Blender parenting to world space.
    bpy.context.view_layer.update()
    world_matrices = {obj.name: obj.matrix_world.copy() for obj in bpy.data.objects}
    for obj in bpy.data.objects:
        if obj.parent is not None:
            obj.parent = None
            obj.matrix_world = world_matrices[obj.name]
    bpy.context.view_layer.update()

    for sys_name in SELECTED_SYSTEMS:
        safe_name = sanitize_filename(sys_name)
        json_path = os.path.join(JSON_DIR, f"{safe_name}.json")

        print(f"PIPELINE_LOG: Parsing graph for {sys_name}")
        if not os.path.exists(json_path):
            print(f"PIPELINE_LOG: Warning: Hierarchy JSON not found at {json_path}. Skipping.")
            continue

        with open(json_path, 'r', encoding="utf-8") as f:
            system_graph = json.load(f)

        chunks = get_mesh_chunks(system_graph)

        for chunk_name, mesh_ids in chunks.items():
            if chunk_name not in SELECTED_CHUNKS or not mesh_ids:
                continue

            print(f"PIPELINE_LOG: Selecting {len(mesh_ids)} meshes for {sys_name} ({chunk_name} chunk)")

            for o in bpy.data.objects:
                try:
                    o.select_set(False)
                except Exception:
                    pass

            temp_linked = []
            chunk_objects = []
            for obj_id in mesh_ids:
                obj = bpy.data.objects.get(obj_id)
                if obj and obj.type in ['MESH', 'CURVE']:
                    if obj.type == 'MESH' and (not obj.data or len(obj.data.polygons) == 0):
                        continue
                    if obj.name not in bpy.context.scene.collection.objects:
                        bpy.context.scene.collection.objects.link(obj)
                        temp_linked.append(obj)
                    obj.hide_set(False)
                    obj.hide_viewport = False
                    obj.hide_render = False
                    obj.select_set(True)
                    chunk_objects.append(obj)

            if len(chunk_objects) > 0:
                print(f"PIPELINE_LOG: Baking missing colors and Exporting Raw_{safe_name}_{chunk_name}.glb")

                # Convert ONLY selected Curve objects to Meshes so their colors can be baked
                curves = [o for o in chunk_objects if o.type == 'CURVE']
                if curves:
                    for o in chunk_objects:
                        o.select_set(False)
                    for c in curves:
                        c.select_set(True)
                    bpy.context.view_layer.objects.active = curves[0]
                    bpy.ops.object.convert(target='MESH')
                    for o in chunk_objects:
                        o.select_set(True)

                # Ensure single-user mesh data, stamp canonicalId, and bake per-polygon material colors
                for obj in chunk_objects:
                    if obj.type != 'MESH' or not obj.data or len(obj.data.polygons) == 0:
                        obj.select_set(False)
                        continue
                    if obj.data.users > 1:
                        obj.data = obj.data.copy()
                    obj.data.name = obj.name
                    obj["canonicalId"] = obj.name
                    obj.data["canonicalId"] = obj.name

                    tag_and_bake_mesh(obj)

                out_filepath = os.path.join(STAGING_DIR, f"Raw_{safe_name}_{chunk_name}.glb")

                # EXPORT GLB
                bpy.ops.export_scene.gltf(
                    filepath=out_filepath,
                    export_format='GLB',
                    use_selection=True,
                    export_apply=True,           # Apply modifiers & world transforms
                    export_extras=True,          # Bakes canonicalId into glTF node & mesh extras
                    export_attributes=True,      # Bakes _tissue_id attribute
                    export_vertex_color='ACTIVE', # Keep vertex colors
                    export_materials='NONE',     # Strip Blender materials
                    export_cameras=False,
                    export_lights=False,
                    export_yup=True
                )

                # Unlink temporarily linked objects so chunks never pollute subsequent exports
                for obj in temp_linked:
                    try:
                        if obj.name in bpy.context.scene.collection.objects:
                            bpy.context.scene.collection.objects.unlink(obj)
                    except Exception:
                        pass

        print(f"PIPELINE_LOG: SYSTEM_DONE: {sys_name}")

    print("PIPELINE_LOG: Exporter finished")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        import traceback
        traceback.print_exc()
        sys.exit(1)
