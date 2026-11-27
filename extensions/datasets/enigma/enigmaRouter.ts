import * as THREE from 'three'
import type { EnigmaNode } from './enigmaStore'

/**
 * Approximate white-matter corridor waypoints in canonical brain space.
 * Used when procedural curved routing is enabled so ENIGMA tracts curve cleanly
 * around the ventricles instead of cutting straight through them.
 */
const WAYPOINTS = {
  CALLOSUM_MIDLINE: new THREE.Vector3(0.0, 1.638, -0.025),
  CALLOSUM_LEFT: new THREE.Vector3(0.016, 1.632, -0.025),
  CALLOSUM_RIGHT: new THREE.Vector3(-0.016, 1.632, -0.025),
  INTERNAL_CAPSULE_LEFT: new THREE.Vector3(0.019, 1.605, -0.028),
  INTERNAL_CAPSULE_RIGHT: new THREE.Vector3(-0.019, 1.605, -0.028)
}

export function buildEnigmaTractCurve(
  nodeA: EnigmaNode,
  centerA: [number, number, number],
  nodeB: EnigmaNode,
  centerB: [number, number, number],
  straight = false
): THREE.CatmullRomCurve3 {
  const pA = new THREE.Vector3(...centerA)
  const pB = new THREE.Vector3(...centerB)

  if (straight) {
    return new THREE.CatmullRomCurve3([pA, pB])
  }

  const isCrossHemisphere =
    (nodeA.hemisphere === 'left' && nodeB.hemisphere === 'right') ||
    (nodeA.hemisphere === 'right' && nodeB.hemisphere === 'left')

  const isCorticoSubcortical =
    (nodeA.type === 'cortical' && nodeB.type === 'subcortical') ||
    (nodeA.type === 'subcortical' && nodeB.type === 'cortical')

  const points: THREE.Vector3[] = [pA]

  if (isCrossHemisphere && nodeA.type === 'cortical' && nodeB.type === 'cortical') {
    const fromLeft = pA.x > 0
    const w1 = fromLeft ? WAYPOINTS.CALLOSUM_LEFT : WAYPOINTS.CALLOSUM_RIGHT
    const w2 = fromLeft ? WAYPOINTS.CALLOSUM_RIGHT : WAYPOINTS.CALLOSUM_LEFT
    const avgZ = (pA.z + pB.z) * 0.5
    points.push(
      w1.clone().setZ(THREE.MathUtils.lerp(pA.z, avgZ, 0.5)),
      WAYPOINTS.CALLOSUM_MIDLINE.clone().setZ(avgZ),
      w2.clone().setZ(THREE.MathUtils.lerp(pB.z, avgZ, 0.5))
    )
  } else if (isCorticoSubcortical) {
    const corticalCenter = nodeA.type === 'cortical' ? centerA : centerB
    const capsule = (corticalCenter[0] > 0 ? WAYPOINTS.INTERNAL_CAPSULE_LEFT : WAYPOINTS.INTERNAL_CAPSULE_RIGHT).clone()
    capsule.z = THREE.MathUtils.lerp(pA.z, pB.z, 0.5)
    points.push(capsule)
  } else {
    const midPoint = new THREE.Vector3().addVectors(pA, pB).multiplyScalar(0.5)
    const centerPull = new THREE.Vector3(0.0, 1.60, -0.03)
    points.push(new THREE.Vector3().lerpVectors(midPoint, centerPull, 0.18))
  }

  points.push(pB)
  return new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5)
}
