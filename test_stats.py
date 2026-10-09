import bpy
import bmesh

depsgraph = bpy.context.evaluated_depsgraph_get()

def get_stats(coll_name):
    coll = bpy.data.collections.get(coll_name)
    if not coll: return 0, 0
    verts = 0
    tris = 0
    for obj in coll.all_objects:
        if obj.type == 'MESH':
            eval_obj = obj.evaluated_get(depsgraph)
            mesh = eval_obj.to_mesh()
            verts += len(mesh.vertices)
            tris += len(mesh.polygons)
            eval_obj.to_mesh_clear()
    return verts, tris

v1, t1 = get_stats('7: Nervous system & Sense organs')
v2, t2 = get_stats('1: Skeletal system')
v_total, t_total = 0, 0
for obj in bpy.data.objects:
    if obj.type == 'MESH':
        eval_obj = obj.evaluated_get(depsgraph)
        try:
            mesh = eval_obj.to_mesh()
            v_total += len(mesh.vertices)
            t_total += len(mesh.polygons)
            eval_obj.to_mesh_clear()
        except: pass

print(f"Nervous System: {v1} verts, {t1} tris")
print(f"Skeletal System: {v2} verts, {t2} tris")
print(f"Total Scene: {v_total} verts, {t_total} tris")
