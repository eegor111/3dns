import bpy
import json

bpy.ops.wm.open_mainfile(filepath=r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend")

results = {}
for name in ["Ascending aorta", "Cavernous sinus.l", "Pulmonary trunk", "Anterior communicating artery"]:
    obj = bpy.data.objects.get(name)
    if obj:
        results[name] = obj.type

with open(r"C:\repos\3dns\.temp\type_results.json", "w") as f:
    json.dump(results, f, indent=2)
