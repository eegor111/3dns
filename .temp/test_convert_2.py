import bpy

bpy.ops.wm.open_mainfile(filepath=r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend")

bpy.ops.object.select_all(action='DESELECT')
obj = bpy.data.objects.get("Ascending aorta")

if obj.name not in bpy.context.collection.objects:
    bpy.context.collection.objects.link(obj)
obj.hide_set(False)
obj.hide_viewport = False
obj.select_set(True)
bpy.context.view_layer.objects.active = obj

print("Before convert:", obj.type)
bpy.ops.object.convert(target='MESH')
print("After convert:", obj.type)
