import bpy
import json

bpy.ops.wm.open_mainfile(filepath=r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend")

mat = bpy.data.materials.get("Abductor")
val = None
if mat and mat.use_nodes:
    for node in mat.node_tree.nodes:
        if node.type == 'GROUP' and 'Color2' in node.inputs:
            input_soc = node.inputs['Color2']
            if input_soc.is_linked:
                linked_node = input_soc.links[0].from_node
                if linked_node.type == 'RGB':
                    val = list(linked_node.outputs['Color'].default_value)
                elif linked_node.type == 'GAMMA':
                    # get color input of gamma
                    if linked_node.inputs['Color'].is_linked:
                        pass
                    else:
                        val = list(linked_node.inputs['Color'].default_value)
            else:
                val = list(input_soc.default_value)
            break

with open(r"C:\repos\3dns\.temp\mat_color_test2.json", "w") as f:
    json.dump({"color": val}, f)
