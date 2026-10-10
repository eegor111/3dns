import bpy

bpy.ops.wm.open_mainfile(filepath=r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend")

bpy.ops.object.select_all(action='DESELECT')
obj = bpy.data.objects.get("Acromial part of deltoid muscle.l")
if obj.name not in bpy.context.collection.objects:
    bpy.context.collection.objects.link(obj)
obj.hide_set(False)
obj.hide_viewport = False
obj.select_set(True)

bpy.ops.export_scene.gltf(
    filepath=r"C:\repos\3dns\.temp\muscle_test.glb",
    export_format='GLB',
    use_selection=True,
    export_apply=True,
    export_vertex_color='ACTIVE',
    export_materials='EXPORT'
)
