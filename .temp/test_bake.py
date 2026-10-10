import bpy
import json

bpy.ops.wm.open_mainfile(filepath=r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend")

obj = bpy.data.objects.get("Ascending aorta")
mat = obj.active_material

base_color = (1.0, 1.0, 1.0, 1.0)
for node in mat.node_tree.nodes:
    if node.type == 'BSDF_PRINCIPLED':
        base_color = list(node.inputs['Base Color'].default_value)
        break

color_attr = obj.data.color_attributes.new(
    name="COLOR_0",
    type='BYTE_COLOR',
    domain='CORNER',
)
for i in range(len(color_attr.data)):
    color_attr.data[i].color = base_color

print("First vertex color: ", list(color_attr.data[0].color))
