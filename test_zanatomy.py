import bpy
import json

target = bpy.data.collections.get('1: Skeletal system')
roots = [obj for obj in target.objects if not obj.parent]
info = {
    "root_objects_count": len(roots),
    "sample_root": roots[0].name if roots else None,
    "sample_root_children": [c.name for c in roots[0].children] if roots and roots[0].children else []
}

with open('C:/repos/3dns/zanatomy_test.json', 'w') as f:
    json.dump(info, f, indent=2)
