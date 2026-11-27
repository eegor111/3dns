/**
 * Domain-blind registry for per-frame entity transforms (e.g., joint/organ rotation around a world pivot).
 *
 * Lives outside React (just like `simValues` in variableRegistry) so extensions can drive smooth
 * 60 fps kinematics/animatronics or physiological motion without triggering React re-renders.
 * Viewport renderers (such as `extensions/capabilities/threejs`) read and apply these in `useFrame`.
 */

export interface EntityPivotRotation {
  /** World-space pivot [x, y, z] around which the entity's meshes rotate */
  pivot: [number, number, number]
  /** Euler angles [rx, ry, rz] in radians (YXZ order: yaw around Y, pitch around X) */
  rotation: [number, number, number]
}

const activeRotations = new Map<string, EntityPivotRotation>()

/** Set or update a world-space pivot rotation for an entity ID (mutates in place for zero GC churn) */
export function setEntityRotation(
  entityId: string,
  pivot: readonly [number, number, number],
  rx: number,
  ry: number,
  rz = 0
): void {
  const existing = activeRotations.get(entityId)
  if (existing) {
    existing.pivot[0] = pivot[0]
    existing.pivot[1] = pivot[1]
    existing.pivot[2] = pivot[2]
    existing.rotation[0] = rx
    existing.rotation[1] = ry
    existing.rotation[2] = rz
  } else {
    activeRotations.set(entityId, {
      pivot: [pivot[0], pivot[1], pivot[2]],
      rotation: [rx, ry, rz]
    })
  }
}

/** Clear a single entity's runtime rotation (renderer restores its rest pose on the next frame) */
export function clearEntityRotation(entityId: string): void {
  activeRotations.delete(entityId)
}

/** Clear multiple entities' runtime rotations */
export function clearEntityRotations(entityIds: Iterable<string>): void {
  for (const id of entityIds) {
    activeRotations.delete(id)
  }
}

export function getEntityRotations(): ReadonlyMap<string, EntityPivotRotation> {
  return activeRotations
}

export function hasEntityRotations(): boolean {
  return activeRotations.size > 0
}
