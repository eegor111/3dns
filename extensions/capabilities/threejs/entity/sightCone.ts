import * as THREE from 'three'
import { CONTAINED, INTERSECTED, NOT_INTERSECTED, type MeshBVH } from 'three-mesh-bvh'

/**
 * Geometric tests against the viewing cone from the camera apex (`origin`) to the selection
 * (`origin + dir * length`, disk radius `endRadius`).
 *
 * Used by `useCutaway` in `hide-sight` mode:
 * - Fast broad-phase / lightweight mode: `sphereHitsSightCone` (O(1) per mesh)
 * - Exact mode: `meshHitsSightCone` filters by sphere, then queries the mesh's `MeshBVH`
 *   so a mesh is hidden iff an actual triangle enters the cone, stopping at the first hit.
 */

export interface SightCone {
  origin: THREE.Vector3
  dir: THREE.Vector3
  length: number
  endRadius: number
  tanTheta: number
  invCosTheta: number
  secSq: number
}

// Reusable scratch objects to keep per-frame cutaway checks allocation-free
const _offset = new THREE.Vector3()
const _boxCenter = new THREE.Vector3()
const _boxHalf = new THREE.Vector3()
const _invMatrix = new THREE.Matrix4()
const _localOrigin = new THREE.Vector3()
const _localTarget = new THREE.Vector3()
const _localDir = new THREE.Vector3()
const _localCone: SightCone = {
  origin: _localOrigin,
  dir: _localDir,
  length: 0,
  endRadius: 0,
  tanTheta: 0,
  invCosTheta: 1,
  secSq: 1
}
const _r0 = new THREE.Vector3()
const _edge = new THREE.Vector3()
const _ray = new THREE.Ray()
const _rayHit = new THREE.Vector3()

/** Populate `out` with derived trigonometric constants for a capped viewing cone. */
export function setSightCone(
  out: SightCone,
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  length: number,
  endRadius: number
): SightCone {
  out.origin.copy(origin)
  out.dir.copy(dir)
  out.length = length
  out.endRadius = endRadius
  const tanTheta = length > 1e-6 ? endRadius / length : 0
  out.tanTheta = tanTheta
  out.secSq = 1 + tanTheta * tanTheta
  out.invCosTheta = Math.sqrt(out.secSq)
  return out
}

/** True if a sphere intersects the capped viewing cone (or touches its front). */
export function sphereHitsSightCone(
  center: THREE.Vector3,
  radius: number,
  cone: SightCone
): boolean {
  _offset.subVectors(center, cone.origin)
  const along = _offset.dot(cone.dir)
  if (along + radius <= 0 || along - radius >= cone.length) return false

  const lenSq = _offset.lengthSq()
  const perpSq = Math.max(0, lenSq - along * along)

  if (along <= 0) {
    return lenSq < radius * radius
  }
  if (along >= cone.length) {
    const da = along - cone.length
    const perp = Math.sqrt(perpSq)
    const dp = Math.max(0, perp - cone.endRadius)
    return da * da + dp * dp < radius * radius
  }
  const perp = Math.sqrt(perpSq)
  return perp - along * cone.tanTheta < radius * cone.invCosTheta
}

function pointInCone(p: THREE.Vector3, along: number, cone: SightCone): boolean {
  if (along <= 0 || along >= cone.length) return false
  _offset.subVectors(p, cone.origin)
  const perpSq = _offset.lengthSq() - along * along
  const r = along * cone.tanTheta
  return perpSq < r * r
}

/**
 * Exact test for a line segment `p0 -> p1` against the capped cone.
 * Clips the segment to `0 <= along <= length`, then minimizes the quadratic
 * `f(u) = |r0 + u*e|^2 - sec^2(theta) * along(u)^2` on the clipped interval.
 */
function edgeHitsCone(
  p0: THREE.Vector3,
  along0: number,
  p1: THREE.Vector3,
  along1: number,
  cone: SightCone
): boolean {
  if ((along0 <= 0 && along1 <= 0) || (along0 >= cone.length && along1 >= cone.length)) {
    return false
  }

  let uMin = 0
  let uMax = 1
  const dAlong = along1 - along0
  if (Math.abs(dAlong) > 1e-8) {
    const u0 = -along0 / dAlong
    const u1 = (cone.length - along0) / dAlong
    const lo = Math.min(u0, u1)
    const hi = Math.max(u0, u1)
    if (lo > uMin) uMin = lo
    if (hi < uMax) uMax = hi
    if (uMin > uMax) return false
  }

  _r0.subVectors(p0, cone.origin)
  _edge.subVectors(p1, p0)

  const A = _edge.dot(_edge) - cone.secSq * dAlong * dAlong
  const B = _r0.dot(_edge) - cone.secSq * along0 * dAlong
  const C = _r0.dot(_r0) - cone.secSq * along0 * along0

  // Evaluate f(u) = A*u^2 + 2*B*u + C at endpoints and (if convex) interior minimum
  if ((A * uMin + 2 * B) * uMin + C < 0) return true
  if ((A * uMax + 2 * B) * uMax + C < 0) return true
  if (A > 1e-12) {
    const uStar = THREE.MathUtils.clamp(-B / A, uMin, uMax)
    if ((A * uStar + 2 * B) * uStar + C < 0) return true
  }
  return false
}

function triangleHitsCone(tri: THREE.Triangle, cone: SightCone): boolean {
  const { a, b, c } = tri
  const alongA = _offset.subVectors(a, cone.origin).dot(cone.dir)
  const alongB = _offset.subVectors(b, cone.origin).dot(cone.dir)
  const alongC = _offset.subVectors(c, cone.origin).dot(cone.dir)

  // All vertices behind camera or at/beyond target plane
  if (alongA <= 0 && alongB <= 0 && alongC <= 0) return false
  if (alongA >= cone.length && alongB >= cone.length && alongC >= cone.length) return false

  // 1. Any vertex inside the cone
  if (pointInCone(a, alongA, cone)) return true
  if (pointInCone(b, alongB, cone)) return true
  if (pointInCone(c, alongC, cone)) return true

  // 2. Any edge enters the cone
  if (edgeHitsCone(a, alongA, b, alongB, cone)) return true
  if (edgeHitsCone(b, alongB, c, alongC, cone)) return true
  if (edgeHitsCone(c, alongC, a, alongA, cone)) return true

  // 3. Large triangle spanning across the entire cone: center axis must pierce its interior
  _ray.origin.copy(cone.origin)
  _ray.direction.copy(cone.dir)
  if (_ray.intersectTriangle(a, b, c, false, _rayHit)) {
    const hitDist = _offset.subVectors(_rayHit, cone.origin).dot(cone.dir)
    if (hitDist > 0 && hitDist < cone.length) return true
  }

  return false
}

/**
 * Exact triangle-level check using the mesh's `MeshBVH` (assumed to have already passed
 * the world-space `sphereHitsSightCone` broad phase). Falls back to `true` if the mesh's
 * BVH hasn't finished building in the background yet.
 */
export function meshBvhHitsSightCone(
  mesh: THREE.Mesh,
  worldCone: SightCone,
  worldTarget: THREE.Vector3
): boolean {
  const bvh = (mesh.geometry as THREE.BufferGeometry & { boundsTree?: MeshBVH }).boundsTree
  if (!bvh) return true

  _invMatrix.copy(mesh.matrixWorld).invert()
  _localOrigin.copy(worldCone.origin).applyMatrix4(_invMatrix)
  _localTarget.copy(worldTarget).applyMatrix4(_invMatrix)
  _localDir.subVectors(_localTarget, _localOrigin)
  const localLength = _localDir.length()
  if (localLength < 1e-6) return false
  _localDir.divideScalar(localLength)

  // Cone slope is scale-invariant under uniform transforms
  setSightCone(_localCone, _localOrigin, _localDir, localLength, localLength * worldCone.tanTheta)

  return bvh.shapecast({
    intersectsBounds(box) {
      box.getCenter(_boxCenter)
      box.getSize(_boxHalf).multiplyScalar(0.5)

      // Tight axial extent of the AABB along the cone axis
      const along = _offset.subVectors(_boxCenter, _localCone.origin).dot(_localCone.dir)
      const halfAlong =
        Math.abs(_localCone.dir.x) * _boxHalf.x +
        Math.abs(_localCone.dir.y) * _boxHalf.y +
        Math.abs(_localCone.dir.z) * _boxHalf.z
      if (along + halfAlong <= 0 || along - halfAlong >= _localCone.length) {
        return NOT_INTERSECTED
      }

      const radius = _boxHalf.length()
      if (!sphereHitsSightCone(_boxCenter, radius, _localCone)) {
        return NOT_INTERSECTED
      }

      // Fast-accept if the box's bounding sphere lies wholly inside the cone
      if (along - radius > 0 && along + radius < _localCone.length) {
        const perpSq = Math.max(0, _offset.lengthSq() - along * along)
        const innerR = along * _localCone.tanTheta - radius * _localCone.invCosTheta
        if (innerR > 0 && perpSq < innerR * innerR) return CONTAINED
      }

      return INTERSECTED
    },
    intersectsTriangle(tri, _idx, contained) {
      if (contained) return true
      return triangleHitsCone(tri, _localCone)
    }
  })
}
