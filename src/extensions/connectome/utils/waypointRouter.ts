import * as THREE from 'three'
import type { ConnectomeNode } from '../connectomeStore'

/**
 * Anatomical Landmark Corridors in 3DNS / Z-Anatomy Space.
 * Used by Path 1 procedural routing to bend nerve tracts around
 * ventricles and through true white matter highways.
 */
const WAYPOINTS = {
  // Corpus Callosum (Commissural Arch across hemispheres)
  CALLOSUM_MIDLINE: new THREE.Vector3(0.0, 1.638, -0.025),
  CALLOSUM_LEFT: new THREE.Vector3(0.016, 1.632, -0.025),
  CALLOSUM_RIGHT: new THREE.Vector3(-0.016, 1.632, -0.025),

  // Internal Capsule (Primary V-neck funnel between Cortex & Subcortex)
  INTERNAL_CAPSULE_LEFT: new THREE.Vector3(0.019, 1.605, -0.028),
  INTERNAL_CAPSULE_RIGHT: new THREE.Vector3(-0.019, 1.605, -0.028),

  // Cerebral Peduncles (Midbrain trunk descending into brainstem)
  PEDUNCLE_LEFT: new THREE.Vector3(0.008, 1.555, -0.035),
  PEDUNCLE_RIGHT: new THREE.Vector3(-0.008, 1.555, -0.035),

  // Brainstem Decussation (Medullary Crossing)
  MEDULLA_MIDLINE: new THREE.Vector3(0.0, 1.515, -0.038)
}

/**
 * Generates an anatomically curved 3D Catmull-Rom spline between two brain regions.
 * Avoids cutting through ventricles by routing through physiological waypoints.
 */
export function buildAnatomicalTractCurve(
  nodeA: ConnectomeNode,
  nodeB: ConnectomeNode,
  straight: boolean = false
): THREE.CatmullRomCurve3 {
  const pA = new THREE.Vector3(...nodeA.center)
  const pB = new THREE.Vector3(...nodeB.center)

  if (straight) {
    return new THREE.CatmullRomCurve3([pA, pB])
  }

  const isCrossHemisphere = (nodeA.hemisphere === 'left' && nodeB.hemisphere === 'right') ||
                            (nodeA.hemisphere === 'right' && nodeB.hemisphere === 'left')

  const isCorticoSubcortical = (nodeA.type === 'cortical' && nodeB.type === 'subcortical') ||
                              (nodeA.type === 'subcortical' && nodeB.type === 'cortical')

  const points: THREE.Vector3[] = [pA]

  if (isCrossHemisphere && nodeA.type === 'cortical' && nodeB.type === 'cortical') {
    // 1. Commissural Arch (Corpus Callosum Pathway)
    // Left Cortex -> Callosum Left -> Callosum Arch -> Callosum Right -> Right Cortex
    const fromLeft = pA.x > 0
    const w1 = fromLeft ? WAYPOINTS.CALLOSUM_LEFT : WAYPOINTS.CALLOSUM_RIGHT
    const w2 = fromLeft ? WAYPOINTS.CALLOSUM_RIGHT : WAYPOINTS.CALLOSUM_LEFT

    // Align Z-depth with the nodes
    const avgZ = (pA.z + pB.z) * 0.5
    const midArch = WAYPOINTS.CALLOSUM_MIDLINE.clone().setZ(avgZ)
    const arch1 = w1.clone().setZ(THREE.MathUtils.lerp(pA.z, avgZ, 0.5))
    const arch2 = w2.clone().setZ(THREE.MathUtils.lerp(pB.z, avgZ, 0.5))

    points.push(arch1, midArch, arch2)
  } else if (isCorticoSubcortical) {
    // 2. Projection Fibers (Corona Radiata -> Internal Capsule Funnel)
    const corticalNode = nodeA.type === 'cortical' ? nodeA : nodeB
    const isLeft = corticalNode.center[0] > 0
    const capsuleWaypoint = (isLeft ? WAYPOINTS.INTERNAL_CAPSULE_LEFT : WAYPOINTS.INTERNAL_CAPSULE_RIGHT).clone()

    // Smooth Z interpolation
    capsuleWaypoint.z = THREE.MathUtils.lerp(pA.z, pB.z, 0.5)

    if (nodeA.type === 'cortical') {
      points.push(capsuleWaypoint)
    } else {
      points.push(capsuleWaypoint)
    }
  } else {
    // 3. Intra-hemispheric Cortical U-Fibers / Subcortical Loops
    // Bow slightly inward towards subcortical white matter rather than a straight cord
    const midPoint = new THREE.Vector3().addVectors(pA, pB).multiplyScalar(0.5)
    
    // Softly pull toward brain center to simulate natural white matter curvature
    const centerPull = new THREE.Vector3(0.0, 1.60, -0.03)
    const bowedPoint = new THREE.Vector3().lerpVectors(midPoint, centerPull, 0.18)
    points.push(bowedPoint)
  }

  points.push(pB)

  // Centripetal Catmull-Rom prevents loop overshoot and produces natural organic curves
  return new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5)
}
