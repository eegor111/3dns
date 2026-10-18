import bpy
import os
import sys
import json
import mathutils

# Add the script directory to sys.path so we can import mesh_math
script_dir = os.path.dirname(os.path.abspath(__file__))
if script_dir not in sys.path:
    sys.path.append(script_dir)

import mesh_math

def flush_print(msg):
    print(msg)
    sys.stdout.flush()

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def get_non_manifold_count(obj):
    """
    Returns the number of non-manifold edges. Open boundaries (like nerve ends) count as non-manifold.
    """
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    
    count = sum(1 for e in bm.edges if not e.is_manifold)
    
    bm.free()
    return count

def binary_search_decimate(obj, mode, metric_name, initial_properties, max_attempts=4, loss_threshold=0.02, cached_ratio=None):
    """
    Applies decimation using binary search.
    mode: 'COLLAPSE' or 'DISSOLVE'
    metric_name: 'VOLUME' or 'DIAGONAL'
    """
    mod = obj.modifiers.new(name="Decimate", type='DECIMATE')
    mod.decimate_type = mode
    
    if cached_ratio is not None:
        if mode == 'COLLAPSE':
            mod.ratio = cached_ratio
        elif mode == 'DISSOLVE':
            mod.angle_limit = cached_ratio * 20 * (3.14159 / 180.0)
            
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
        flush_print(f"PIPELINE_LOG: Fast-Tracked {obj.name} (ratio: {cached_ratio:.2f})")
        return cached_ratio, 0.0

    best_ratio = 1.0
    best_loss = 0.0
    best_success = False
    
    low = 0.05
    high = 0.95
    current_ratio = 0.5
    
    # Store original data if needed, but we can just evaluate the modifier
    initial_volume, initial_area, initial_diag = initial_properties
    initial_nm_count = get_non_manifold_count(obj)
    
    for attempt in range(max_attempts):
        if mode == 'COLLAPSE':
            mod.ratio = current_ratio
        elif mode == 'DISSOLVE':
            # For planar/dissolve, ratio isn't a direct parameter, it's angle limit.
            # Map ratio (0 to 1) to angle (say, 1 to 20 degrees).
            mod.angle_limit = current_ratio * 20 * (3.14159 / 180.0)
            
        # Update depsgraph to evaluate modifier
        dg = bpy.context.evaluated_depsgraph_get()
        eval_obj = obj.evaluated_get(dg)
        
        # 1. Check manifold (ensure we didn't drastically break topology)
        # We allow a slight increase in non-manifold edges since decimation can sometimes slightly open geometry
        new_nm_count = get_non_manifold_count(eval_obj)
        if new_nm_count > initial_nm_count + 10:
            # Failed! Too aggressive. Need higher ratio (closer to 1.0)
            low = current_ratio
            current_ratio = (low + high) / 2
            continue
            
        # 2. Check metric
        new_vol, new_area, new_diag = mesh_math.get_mesh_properties(eval_obj)
        
        metric_loss = 0
        if metric_name == 'VOLUME' and initial_volume > 1e-6:
            metric_loss = abs(initial_volume - new_vol) / initial_volume
        elif initial_diag > 0:
            metric_loss = abs(initial_diag - new_diag) / initial_diag
            
        if metric_loss > loss_threshold:
            # Failed! Too aggressive. Need higher ratio
            low = current_ratio
            current_ratio = (low + high) / 2
            continue
            
        # Passed! Save best and try to be more aggressive (lower ratio)
        best_ratio = current_ratio
        best_loss = metric_loss
        best_success = True
        high = current_ratio
        current_ratio = (low + high) / 2
        
    # After loop, apply best found ratio (or keep 1.0 if none succeeded)
    if not best_success:
        # Fallback to a very conservative ratio if all failed
        flush_print(f"PIPELINE_LOG: Fallback to no decimation for {obj.name} (all attempts failed).")
        obj.modifiers.remove(mod)
        return 1.0, 0.0
        
    if mode == 'COLLAPSE':
        mod.ratio = best_ratio
    elif mode == 'DISSOLVE':
        mod.angle_limit = best_ratio * 20 * (3.14159 / 180.0)
        
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    flush_print(f"PIPELINE_LOG: Optimized {obj.name} (ratio: {best_ratio:.2f}, loss: {best_loss*100:.2f}%)")
    
    return best_ratio, best_loss

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if ROOT_DIR not in sys.path: sys.path.append(ROOT_DIR)
from modules.utils import sanitize_filename

def process_system(system_name, chunk_name, input_dir, output_dir, loss_threshold=0.02, cache=None, cache_path=None):
    if cache is None:
        cache = {}
        
    safe_name = sanitize_filename(system_name)
    input_file = os.path.join(input_dir, f"Raw_{safe_name}_{chunk_name}.glb")
    output_file = os.path.join(output_dir, f"Optimized_{safe_name}_{chunk_name}.glb")
    
    if not os.path.exists(input_file):
        return
        
    clear_scene()
    
    # Import raw GLB
    bpy.ops.import_scene.gltf(filepath=input_file)
    bpy.context.view_layer.update()
    
    world_mats = {obj.name: obj.matrix_world.copy() for obj in bpy.context.scene.objects}
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH']
    total_meshes = len(meshes)
    
    flush_print(f"PIPELINE_LOG: SYSTEM_START: {system_name} ({chunk_name})|{total_meshes}")
    
    # Unparent all meshes to world space, make mesh data single-user, and preserve canonicalId
    for obj in meshes:
        canonical_id = obj.get("canonicalId") or (obj.data.get("canonicalId") if obj.data else None) or obj.name
        if obj.parent is not None:
            obj.parent = None
            obj.matrix_world = world_mats[obj.name]
        if obj.data.users > 1:
            obj.data = obj.data.copy()
        obj.name = canonical_id
        obj.data.name = canonical_id
        obj["canonicalId"] = canonical_id
        obj.data["canonicalId"] = canonical_id

    # Remove any leftover non-mesh container objects so the exported scene graph is 100% flat
    for obj in list(bpy.context.scene.objects):
        if obj.type != 'MESH':
            bpy.data.objects.remove(obj, do_unlink=True)
            
    cache_dirty = False
    failed_decimation_count = 0
            
    for obj in meshes:
        canonical_id = obj.get("canonicalId") or obj.name

        # 1. Sanitation: Micro-Weld Modifier
        weld_mod = obj.modifiers.new(name="Sanitation_Weld", type='WELD')
        weld_mod.merge_threshold = 0.0001
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=weld_mod.name)
        
        # Determine vertex count after sanitation
        vert_count = len(obj.data.vertices)
        
        # Check cache
        cached_ratio = None
        mesh_cache = cache.get(canonical_id) or cache.get(obj.name)
        if mesh_cache and mesh_cache.get("raw_vertices") == vert_count and mesh_cache.get("loss_threshold") == loss_threshold:
            cached_ratio = mesh_cache.get("ratio")
            
        # 2. Geometric Classification
        geom_type, props = mesh_math.classify_geometry(obj)
        
        # 3. Routing
        best_ratio = 1.0
        best_loss = 0.0
        if geom_type == 'SOLID':
            best_ratio, best_loss = binary_search_decimate(obj, 'COLLAPSE', 'VOLUME', props, loss_threshold=loss_threshold, cached_ratio=cached_ratio)
        elif geom_type == 'TUBE':
            best_ratio, best_loss = binary_search_decimate(obj, 'COLLAPSE', 'DIAGONAL', props, loss_threshold=loss_threshold, cached_ratio=cached_ratio)
        elif geom_type == 'SHEET':
            best_ratio, best_loss = binary_search_decimate(obj, 'DISSOLVE', 'DIAGONAL', props, loss_threshold=loss_threshold, cached_ratio=cached_ratio)
            
        if best_ratio == 1.0:
            failed_decimation_count += 1

        # Re-ensure canonicalId on both object and mesh data after modifiers applied
        obj["canonicalId"] = canonical_id
        obj.data["canonicalId"] = canonical_id
            
        # Update cache if it was newly calculated
        if cached_ratio is None:
            cache[canonical_id] = {
                "raw_vertices": vert_count,
                "topology": geom_type,
                "ratio": best_ratio,
                "loss": best_loss,
                "loss_threshold": loss_threshold
            }
            cache_dirty = True
            
    # Ensure active color attribute is set on every mesh before export
    for obj in meshes:
        if hasattr(obj.data, "color_attributes") and len(obj.data.color_attributes) > 0:
            obj.data.color_attributes.active_color = obj.data.color_attributes[0]
            obj.data.color_attributes.render_color_index = 0

    # Export optimized GLB
    bpy.ops.export_scene.gltf(
        filepath=output_file,
        export_format='GLB',
        use_selection=False,
        export_apply=True,
        export_extras=True,
        export_attributes=True,
        export_vertex_color='ACTIVE',
        export_materials='NONE',
        export_yup=True
    )
    
    if cache_dirty and cache_path:
        with open(cache_path, "w") as f:
            json.dump(cache, f, indent=4)
    
    flush_print(f"PIPELINE_LOG: SYSTEM_DONE: {system_name} ({chunk_name})|{failed_decimation_count}")


if __name__ == "__main__":
    input_dir = os.environ.get("PIPELINE_STAGING_GLB_DIR")
    output_dir = os.environ.get("PIPELINE_OPTIMIZED_GLB_DIR")
    selected_systems_json = os.environ.get("PIPELINE_SELECTED_SYSTEMS")
    
    if not all([input_dir, output_dir, selected_systems_json]):
        flush_print("PIPELINE_LOG: Missing environment variables.")
        sys.exit(1)
        
    selected_systems = json.loads(selected_systems_json)
    selected_chunks = json.loads(os.environ.get("PIPELINE_SELECTED_CHUNKS", '["core", "detail"]'))
    
    # Load thresholds from pipeline_config.json
    script_dir = os.path.dirname(os.path.abspath(__file__))
    config_path = os.path.join(script_dir, "..", "..", "pipeline_config.json")
    thresholds = {}
    default_threshold = 0.02
    
    if os.path.exists(config_path):
        try:
            with open(config_path, 'r') as f:
                config = json.load(f)
                thresholds = config.get("decimation_loss_thresholds", {})
                default_threshold = thresholds.get("default", 0.02)
        except Exception as e:
            flush_print(f"PIPELINE_LOG: Failed to load config: {e}")
            
    # Load optimization cache
    cache_path = os.path.join(script_dir, "..", "..", "optimization_cache.json")
    opt_cache = {}
    if os.path.exists(cache_path):
        try:
            with open(cache_path, 'r') as f:
                opt_cache = json.load(f)
        except Exception:
            pass
    
    for sys_name in selected_systems:
        threshold = thresholds.get(sys_name, default_threshold)
        for chunk in selected_chunks:
            flush_print(f"PIPELINE_LOG: Processing {sys_name} ({chunk}) with threshold {threshold*100}%")
            process_system(sys_name, chunk, input_dir, output_dir, loss_threshold=threshold, cache=opt_cache, cache_path=cache_path)

