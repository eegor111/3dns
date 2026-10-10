import bpy
import json

bpy.ops.wm.open_mainfile(filepath=r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend")

results = {}
mat1 = bpy.data.materials.get("Abductor")
mat2 = bpy.data.materials.get("Muscle")

if mat1: results["Abductor"] = list(mat1.diffuse_color)
if mat2: results["Muscle"] = list(mat2.diffuse_color)

with open(r"C:\repos\3dns\.temp\diffuse_test.json", "w") as f:
    json.dump(results, f)
