import bpy
import json

bpy.ops.wm.open_mainfile(filepath=r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend")

names = []
for obj in bpy.data.objects:
    if "muscle" in obj.name.lower() or "biceps" in obj.name.lower():
        names.append(obj.name)

with open(r"C:\repos\3dns\.temp\muscle_names.json", "w") as f:
    json.dump(names[:20], f, indent=2)
