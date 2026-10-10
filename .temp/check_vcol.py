import bpy
import json

bpy.ops.wm.open_mainfile(filepath=r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend")

results = {}
obj = bpy.data.objects.get("Acromial part of deltoid muscle.l")
if obj:
    has_vcol = hasattr(obj.data, "color_attributes") and len(obj.data.color_attributes) > 0
    names = [attr.name for attr in obj.data.color_attributes] if has_vcol else []
    results["Acromial part of deltoid muscle.l"] = {
        "has_vcol": has_vcol,
        "names": names,
        "mat": obj.active_material.name if obj.active_material else None
    }
else:
    results["Acromial part of deltoid muscle.l"] = "Not found"

with open(r"C:\repos\3dns\.temp\vcol_results.json", "w") as f:
    json.dump(results, f, indent=2)
