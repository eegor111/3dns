import bpy
import json

bpy.ops.wm.open_mainfile(filepath=r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend")

results = {}
group = bpy.data.node_groups.get("Muscle-Shader")
if group:
    nodes = []
    for node in group.nodes:
        nodes.append({
            "name": node.name,
            "type": node.type
        })
    results["nodes"] = nodes
else:
    results["nodes"] = "Group not found"

with open(r"C:\repos\3dns\.temp\group_test.json", "w") as f:
    json.dump(results, f, indent=2)
