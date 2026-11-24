import bpy
import numpy as np
import mathutils


def get_mesh_properties(obj):
    """
    Returns the volume, surface area, and bounding box diagonal of the given mesh object.
    Requires the object to be evaluated if modifiers are present, but we assume raw geometry here.
    """
    # Ensure we are operating on a mesh
    if obj.type != 'MESH':
        return 0, 0, 0
    
    # Use bmesh to calculate exact volume and area
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.transform(obj.matrix_world) # Apply transforms
    
    try:
        volume = abs(bm.calc_volume())
    except Exception:
        volume = 0.0
    area = sum(f.calc_area() for f in bm.faces)
    
    bm.free()
    
    # Calculate bounding box diagonal
    bbox = [obj.matrix_world @ mathutils.Vector(corner) for corner in obj.bound_box]
    min_corner = mathutils.Vector((min(v.x for v in bbox), min(v.y for v in bbox), min(v.z for v in bbox)))
    max_corner = mathutils.Vector((max(v.x for v in bbox), max(v.y for v in bbox), max(v.z for v in bbox)))
    diagonal = (max_corner - min_corner).length
    
    return volume, area, diagonal

def classify_geometry(obj):
    """
    Classifies a mesh as 'SOLID', 'TUBE', or 'SHEET'.
    Returns (classification_string, (volume, area, diagonal))
    """
    import mathutils
    
    volume, area, diagonal = get_mesh_properties(obj)
    
    if volume <= 1e-7:
        return 'SHEET', (volume, area, diagonal)
        
    # 1. Thinness Test
    ratio = area / volume
    # A simple sphere has area/volume = 3/r. Thin sheets/tubes have much higher ratios.
    # We can use a threshold. Let's pick a reasonable one based on Z-Anatomy scale (meters).
    # Nerves often have ratio > 5000, while organs < 500.
    is_thin = ratio > 1000 
    
    if not is_thin:
        return 'SOLID', (volume, area, diagonal)
        
    # 2. Shape Test (PCA)
    # Extract vertices
    vertices = np.array([obj.matrix_world @ v.co for v in obj.data.vertices])
    if len(vertices) < 4:
        return 'SOLID', (volume, area, diagonal)
        
    # Center the data
    center = np.mean(vertices, axis=0)
    centered = vertices - center
    
    # Covariance matrix
    cov = np.cov(centered.T)
    
    # Eigenvalues
    eigenvalues, _ = np.linalg.eigh(cov)
    # Sort descending
    eigenvalues = np.sort(eigenvalues)[::-1]
    
    # Normalize eigenvalues
    total_variance = np.sum(eigenvalues)
    if total_variance == 0:
        return 'SOLID', (volume, area, diagonal)
        
    normalized = eigenvalues / total_variance
    
    # If the first axis accounts for > 80% of variance, it's a 1D tube/line
    if normalized[0] > 0.8:
        return 'TUBE', (volume, area, diagonal)
    else:
        # Otherwise it's spread across 2 or 3 axes. If the 3rd is very small, it's a sheet.
        if normalized[2] < 0.05:
            return 'SHEET', (volume, area, diagonal)
        else:
            # Fallback
            return 'SOLID', (volume, area, diagonal)

