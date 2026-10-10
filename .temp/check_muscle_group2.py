import bpy
import json

bpy.ops.wm.open_mainfile(filepath=r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend")

results = {}
mat = bpy.data.materials.get("Abductor")
if mat and mat.use_nodes:
    group_node = mat.node_tree.nodes.get("Muscle-Shader")
    if group_node and group_node.node_tree:
        nodes = []
        for n in group_node.node_tree.nodes:
            nodes.append({
                "name": n.name,
                "type": n.type,
                "outputs": [o.default_value if hasattr(o, 'default_value') else None for o in n.outputs]
            })
        results["nodes"] = nodes
    else:
        results["nodes"] = "Node tree for group not found"

with open(r"C:\repos\3dns\.temp\group_test2.json", "w") as f:
    json.dump(results, f, indent=2)
