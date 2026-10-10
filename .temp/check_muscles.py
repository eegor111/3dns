import bpy
import json

bpy.ops.wm.open_mainfile(filepath=r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend")

muscle = bpy.data.objects.get("Biceps brachii.l")
fascia = bpy.data.objects.get("Pectoral fascia")

results = {}
for name in ["Biceps brachii.l", "Deltoid.l"]:
    obj = bpy.data.objects.get(name)
    if obj:
        mat = obj.active_material
        has_vcol = hasattr(obj.data, "color_attributes") and len(obj.data.color_attributes) > 0
        mat_color = None
        
        if mat and mat.use_nodes:
            for node in mat.node_tree.nodes:
                if node.type == 'BSDF_PRINCIPLED':
                    mat_color = list(node.inputs['Base Color'].default_value)
                    break
                elif node.type == 'RGB':
                    mat_color = list(node.outputs['Color'].default_value)
                    break

        results[name] = {
            "type": obj.type,
            "has_vcol": has_vcol,
            "mat": mat.name if mat else None,
            "mat_color": mat_color
        }

with open(r"C:\repos\3dns\.temp\muscle_results.json", "w") as f:
    json.dump(results, f, indent=2)
