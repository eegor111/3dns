import bpy
import json

bpy.ops.wm.open_mainfile(filepath=r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend")

objs_to_check = ["Ascending aorta", "Cavernous sinus.l", "Pulmonary trunk"]
results = {}

for name in objs_to_check:
    obj = bpy.data.objects.get(name)
    if not obj:
        results[name] = "Not found"
        continue
    
    mat = obj.active_material
    has_vcol = hasattr(obj.data, "color_attributes") and len(obj.data.color_attributes) > 0
    mat_color = None
    node_type = None
    
    if mat and mat.use_nodes:
        for node in mat.node_tree.nodes:
            if node.type == 'BSDF_PRINCIPLED':
                mat_color = list(node.inputs['Base Color'].default_value)
                node_type = 'BSDF_PRINCIPLED'
                break
            elif node.type == 'RGB':
                mat_color = list(node.outputs['Color'].default_value)
                node_type = 'RGB'
                break
    
    results[name] = {
        "has_vcol": has_vcol,
        "mat": mat.name if mat else None,
        "mat_use_nodes": mat.use_nodes if mat else None,
        "mat_base_color": mat_color,
        "node_type": node_type,
    }

with open(r"C:\repos\3dns\.temp\cv_mats.json", "w") as f:
    json.dump(results, f, indent=2)
