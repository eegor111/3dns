import bpy
import json

bpy.ops.wm.open_mainfile(filepath=r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend")

mat = bpy.data.materials.get("Abductor")
val = None
if mat and mat.use_nodes:
    for node in mat.node_tree.nodes:
        if node.type == 'GROUP' and 'Color2' in node.inputs:
            val = list(node.inputs['Color2'].default_value)
            break

with open(r"C:\repos\3dns\.temp\mat_color_test.json", "w") as f:
    json.dump({"color": val}, f)
