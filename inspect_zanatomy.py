import bpy
import json

def inspect_blend():
    info = {
        "collections": [],
        "total_objects": len(bpy.data.objects),
        "total_meshes": len(bpy.data.meshes),
        "total_materials": len(bpy.data.materials),
        "custom_properties_found": set(),
        "modifiers_found": set()
    }
    
    root_colls = bpy.context.scene.collection.children
    for coll in root_colls:
        info["collections"].append(analyze_coll(coll))
            
    for obj in bpy.data.objects:
        for key in obj.keys():
            if not key.startswith('_'):
                info["custom_properties_found"].add(key)
        for mod in obj.modifiers:
            info["modifiers_found"].add(mod.type)
            
    info["custom_properties_found"] = list(info["custom_properties_found"])
    info["modifiers_found"] = list(info["modifiers_found"])

    with open('C:/repos/3dns/zanatomy_report.json', 'w') as f:
        json.dump(info, f, indent=2)

def analyze_coll(coll):
    return {
        "name": coll.name,
        "objects_count": len(coll.objects),
        "children_count": len(coll.children),
        "children": [analyze_coll(c) for c in coll.children]
    }

inspect_blend()
