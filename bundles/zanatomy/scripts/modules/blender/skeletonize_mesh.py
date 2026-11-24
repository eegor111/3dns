import bpy
import mathutils
import json
import os
import sys
import math

OUTPUT_SKELETON_FILE = os.getenv("PIPELINE_OUTPUT_SKELETON_FILE")
if not OUTPUT_SKELETON_FILE:
    OUTPUT_SKELETON_FILE = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".temp", "nerve_mesh_skeletons.json"))

os.makedirs(os.path.dirname(OUTPUT_SKELETON_FILE), exist_ok=True)

def to_three_coords(v):
    """
    Converts a 3D coordinate from Blender World Space (Z-up, Y-forward)
    to Three.js / 3DNS coordinate space (Y-up, -Y forward as Z).
    """
    return [round(v.x, 5), round(v.z, 5), round(-v.y, 5)]

def is_nerve_object(obj_name):
    lower = obj_name.lower()
    # Exclude structural folders, senses, bones, muscles, ventricles, vessels
    if lower.endswith(".g") or lower.endswith(".j"):
        return False
    if any(k in lower for k in [
        "ventricle", "ossicle", "lens", "retina", "cochlea", "canal", 
        "iris", "cornea", "meninges", "pubic", "mandib", "bone", "muscle", 
        "artery", "vein", "cartilage", "ligament", "tendon"
    ]):
        return False
    return any(k in lower for k in [
        "nerve", "plexus", "trunk", "ramus", "rami", "chorda",
        "root", "division", "cord", "funiculus", "fasciculus", "ganglion"
    ])

def compute_pca_axis(points):
    """Computes the primary longitudinal axis of a point cloud using power iteration / covariance."""
    n = len(points)
    if n < 2:
        return mathutils.Vector((0, 0, 1))
    
    mean = mathutils.Vector((0, 0, 0))
    for p in points:
        mean += p
    mean /= n

    # Covariance elements
    xx = xy = xz = yy = yz = zz = 0.0
    for p in points:
        d = p - mean
        xx += d.x * d.x
        xy += d.x * d.y
        xz += d.x * d.z
        yy += d.y * d.y
        yz += d.y * d.z
        zz += d.z * d.z

    # Power iteration to find dominant eigenvector
    v = mathutils.Vector((0.0, 0.0, 1.0))
    for _ in range(15):
        next_v = mathutils.Vector((
            xx * v.x + xy * v.y + xz * v.z,
            xy * v.x + yy * v.y + yz * v.z,
            xz * v.x + yz * v.y + zz * v.z
        ))
        length = next_v.length
        if length > 1e-6:
            v = next_v / length
        else:
            break

    return v

def order_proximal_to_distal(three_pts):
    """
    Orders points proximal-to-distal in Three.js coordinate space.
    Proximal root is closer to central spinal canal [X=0, Z=-0.04] or higher Y (superior).
    """
    if len(three_pts) < 2:
        return three_pts

    p_start = three_pts[0]
    p_end = three_pts[-1]

    # Distance to spinal canal at respective heights in Three.js space [X=0, Z=-0.04]
    dist_start = math.sqrt(p_start[0]**2 + (p_start[2] - (-0.04))**2)
    dist_end = math.sqrt(p_end[0]**2 + (p_end[2] - (-0.04))**2)

    # In human anatomy, roots are superior (higher Y) or closer to midline spinal cord
    start_is_proximal = (p_start[1] > p_end[1] + 0.015) or (dist_start < dist_end - 0.02)
    if not start_is_proximal:
        three_pts.reverse()

    return three_pts

def skeletonize_mesh(obj, step_size=0.010):
    """
    Slices a 3D tubular nerve mesh along its principal longitudinal axis,
    computing the 3D centroid of each cross-sectional ring of vertices.
    Returns a list of [x, y, z] points in Three.js space.
    """
    mesh = obj.data
    if not mesh or len(mesh.vertices) == 0:
        return None

    matrix = obj.matrix_world
    world_verts = [matrix @ v.co for v in mesh.vertices]
    n_verts = len(world_verts)

    if n_verts < 8:
        c = sum(world_verts, mathutils.Vector((0, 0, 0))) / n_verts
        return [to_three_coords(c)]

    axis = compute_pca_axis(world_verts)
    projections = [v.dot(axis) for v in world_verts]
    min_proj = min(projections)
    max_proj = max(projections)
    length = max_proj - min_proj

    if length < 0.008:
        c = sum(world_verts, mathutils.Vector((0, 0, 0))) / n_verts
        return [to_three_coords(c)]

    n_bins = max(3, min(50, int(math.ceil(length / step_size))))
    bin_size = length / n_bins

    bins = [[] for _ in range(n_bins)]
    for v, proj in zip(world_verts, projections):
        bin_idx = int((proj - min_proj) / bin_size)
        if bin_idx >= n_bins:
            bin_idx = n_bins - 1
        bins[bin_idx].append(v)

    centroids = []
    for b in bins:
        if b:
            centroid = sum(b, mathutils.Vector((0, 0, 0))) / len(b)
            centroids.append(centroid)

    if len(centroids) < 2:
        c = sum(world_verts, mathutils.Vector((0, 0, 0))) / n_verts
        return [to_three_coords(c)]

    three_pts = [to_three_coords(pt) for pt in centroids]
    return order_proximal_to_distal(three_pts)

def skeletonize_curve(obj):
    """
    Extracts the authored 3D centerline points directly from a Blender CURVE object.
    Preserves all distinct splines (e.g. 11 intercostal nerves T1-T11).
    Returns a dict with 'splines' and 'points' in Three.js space.
    """
    matrix = obj.matrix_world
    curve_data = obj.data
    splines = []

    for spline in curve_data.splines:
        raw_points = []
        if spline.bezier_points and len(spline.bezier_points) > 0:
            for bp in spline.bezier_points:
                raw_points.append(matrix @ bp.co)
        elif spline.points and len(spline.points) > 0:
            for p in spline.points:
                raw_points.append(matrix @ mathutils.Vector((p.co.x, p.co.y, p.co.z)))
        if raw_points:
            three_pts = [to_three_coords(p) for p in raw_points]
            three_pts = order_proximal_to_distal(three_pts)
            splines.append(three_pts)

    if not splines:
        return None

    # For multi-spline curves (e.g. 11 intercostal ribs, plexus roots),
    # filter out stray artifact splines (e.g. single-vertex orphan nodes left at the hands)
    if len(splines) > 1:
        # Filter out 1-point splines when larger splines exist
        multi_pt_splines = [s for s in splines if len(s) >= 2]
        if multi_pt_splines:
            splines = multi_pt_splines

        y_coords = [s[0][1] for s in splines]
        y_median = sorted(y_coords)[len(y_coords) // 2]
        # Keep only splines within reasonable vertical distance (0.28m) of the anatomical cluster
        valid_splines = [s for s in splines if abs(s[0][1] - y_median) < 0.28]
        if valid_splines:
            splines = valid_splines
        splines.sort(key=lambda s: -s[0][1])

    # For points: select the longest continuous spline (the main anatomical trunk)
    def s_len(s):
        return sum(math.dist(s[i], s[i+1]) for i in range(len(s)-1))
    primary_spline = max(splines, key=s_len) if splines else []

    return {
        "splines": splines,
        "points": primary_spline
    }

def skeletonize_object(obj):
    if obj.type == 'CURVE':
        res = skeletonize_curve(obj)
        if res:
            return res
        # Fallback to evaluating depsgraph mesh
        try:
            dg = bpy.context.evaluated_depsgraph_get()
            eval_obj = obj.evaluated_get(dg)
            pts = skeletonize_mesh(eval_obj)
            if pts:
                return {"splines": [pts], "points": pts}
            return None
        except Exception:
            return None
    elif obj.type == 'MESH':
        pts = skeletonize_mesh(obj)
        if pts:
            return {"splines": [pts], "points": pts}
        return None
    return None

def main():
    print("PIPELINE_LOG: Initializing 3DNS 100% True Mesh & Curve Skeletonizer inside Blender...")
    
    skeletons = {}
    processed_count = 0

    for obj in bpy.data.objects:
        if obj.type not in ['MESH', 'CURVE']:
            continue
        if not is_nerve_object(obj.name):
            continue

        try:
            res = skeletonize_object(obj)
            if res and res.get("points") and len(res["points"]) >= 1:
                all_pts = res["points"]
                center = [
                    round(sum(p[0] for p in all_pts) / len(all_pts), 5),
                    round(sum(p[1] for p in all_pts) / len(all_pts), 5),
                    round(sum(p[2] for p in all_pts) / len(all_pts), 5)
                ]
                skeletons[obj.name] = {
                    "points": res["points"],
                    "splines": res.get("splines", [res["points"]]),
                    "num_points": len(res["points"]),
                    "num_splines": len(res.get("splines", [res["points"]])),
                    "bounds_center": center
                }
                processed_count += 1
                if processed_count % 25 == 0:
                    print(f"PIPELINE_LOG: Skeletonized {processed_count} nerve pathways...")
        except Exception as e:
            print(f"PIPELINE_LOG: Warning processing {obj.name}: {e}")

    print(f"PIPELINE_LOG: Successfully extracted centerlines for {processed_count} nerve structures.")
    
    with open(OUTPUT_SKELETON_FILE, "w", encoding="utf-8") as f:
        json.dump(skeletons, f, indent=2)

    print(f"PIPELINE_LOG: Exported skeletons cache to {OUTPUT_SKELETON_FILE}")

if __name__ == "__main__":
    main()
