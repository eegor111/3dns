import bpy
import json

bpy.ops.wm.open_mainfile(filepath=r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend")

results = {}
mat = bpy.data.materials.get("Abductor")
if mat and mat.use_nodes:
    nodes = []
    for node in mat.node_tree.nodes:
        nodes.append({
            "name": node.name,
            "type": node.type,
            "inputs": [i.name for i in node.inputs],
            "outputs": [o.name for o in node.outputs]
        })
    results["nodes"] = nodes
else:
    results["nodes"] = "No nodes or material not found"

with open(r"C:\repos\3dns\.temp\mat_results.json", "w") as f:
    json.dump(results, f, indent=2)
