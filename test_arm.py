import bpy
arms = [o.name for o in bpy.data.objects if o.type == 'ARMATURE']
print("Armatures:", arms)
