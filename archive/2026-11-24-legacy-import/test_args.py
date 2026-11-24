import bpy
print(dir(bpy.ops.export_scene.gltf.get_rna_type().properties))
print([p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties])
