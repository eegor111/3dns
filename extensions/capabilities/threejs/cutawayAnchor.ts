import type * as THREE from 'three'

/**
 * Where the selection cutaway plane sits, and when it runs. Shared by the cutaway itself
 * (EntityRenderer) and its on-screen helper (camera/CameraScene), so both always agree.
 * Rules: docs/VIEWPORT_VISIBILITY.md.
 */

export type CutawayAnchor = 'selection' | 'pivot'

type Bounds = { center: [number, number, number]; radius: number } | null

/** The plane runs while the cutaway is on and something is selected, or always when `alwaysOn` */
export const isCutPlaneOn = (cutawayEnabled: boolean, alwaysOn: boolean, selectedNodeId: string | null): boolean =>
  cutawayEnabled && (alwaysOn || selectedNodeId !== null)

/**
 * Writes the plane's anchor into `out`.
 * 'selection': the selected object's framed bounds, else its hierarchy centre, else the orbit pivot.
 * 'pivot', or nothing selected: the orbit pivot.
 */
export function resolveCutAnchor(
  out: THREE.Vector3,
  anchor: CutawayAnchor,
  selectedNodeId: string | null,
  targetBounds: Bounds,
  selectedNodeCenter: [number, number, number] | null,
  pivot: THREE.Vector3
): THREE.Vector3 {
  if (anchor === 'selection' && selectedNodeId !== null) {
    if (targetBounds) return out.set(targetBounds.center[0], targetBounds.center[1], targetBounds.center[2])
    if (selectedNodeCenter) return out.set(selectedNodeCenter[0], selectedNodeCenter[1], selectedNodeCenter[2])
  }
  return out.copy(pivot)
}

/** Bounds that size the ghost fade and sight cone: the selection's, only while something is selected */
export const cutFrameBounds = (selectedNodeId: string | null, targetBounds: Bounds): Bounds =>
  selectedNodeId !== null ? targetBounds : null
