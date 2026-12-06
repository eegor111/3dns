import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { getEntityRotations, hasEntityRotations } from '@core/store'

/**
 * Applies generic per-frame world-space pivot rotations from Core's entityTransforms registry,
 * restoring rest poses when rotations are cleared.
 */
export function useEntityTransforms(
  meshMapRef: React.MutableRefObject<Map<string, THREE.Mesh[]>>
) {
  const prevTransformedMeshesRef = useRef<Set<THREE.Mesh>>(new Set())
  const nextTransformedMeshesRef = useRef<Set<THREE.Mesh>>(new Set())
  const transformScratchRef = useRef({
    pivot: new THREE.Vector3(),
    worldPos: new THREE.Vector3(),
    parentQuat: new THREE.Quaternion(),
    restWorldQuat: new THREE.Quaternion(),
    rotQuat: new THREE.Quaternion(),
    rotEuler: new THREE.Euler(0, 0, 0, 'YXZ')
  })

  useFrame(() => {
    const prevTransformed = prevTransformedMeshesRef.current
    if (!hasEntityRotations() && prevTransformed.size === 0) return

    const nextTransformed = nextTransformedMeshesRef.current
    nextTransformed.clear()
    const rotations = getEntityRotations()
    const s = transformScratchRef.current

    // Collect all targeted meshes in this scene first so nested children don't double-rotate
    for (const entityId of rotations.keys()) {
      const meshes = meshMapRef.current.get(entityId)
      if (!meshes) continue
      for (let i = 0; i < meshes.length; i++) {
        nextTransformed.add(meshes[i])
      }
    }

    for (const [entityId, tr] of rotations.entries()) {
      const meshes = meshMapRef.current.get(entityId)
      if (!meshes) continue

      s.rotEuler.set(tr.rotation[0], tr.rotation[1], tr.rotation[2], 'YXZ')
      s.rotQuat.setFromEuler(s.rotEuler)
      s.pivot.set(tr.pivot[0], tr.pivot[1], tr.pivot[2])

      for (let i = 0; i < meshes.length; i++) {
        const mesh = meshes[i]
        // Skip if an ancestor mesh is already being rotated in this pass
        let ancestor = mesh.parent
        let hasRotatedAncestor = false
        while (ancestor) {
          if (nextTransformed.has(ancestor as THREE.Mesh)) {
            hasRotatedAncestor = true
            break
          }
          ancestor = ancestor.parent
        }
        if (hasRotatedAncestor) {
          nextTransformed.delete(mesh)
          continue
        }

        if (!mesh.userData.restPosition) {
          mesh.userData.restPosition = mesh.position.clone()
          mesh.userData.restQuaternion = mesh.quaternion.clone()
        }

        const restPos = mesh.userData.restPosition as THREE.Vector3
        const restQuat = mesh.userData.restQuaternion as THREE.Quaternion

        if (mesh.parent) {
          mesh.parent.updateWorldMatrix(true, false)
          s.worldPos.copy(restPos).applyMatrix4(mesh.parent.matrixWorld)
          mesh.parent.getWorldQuaternion(s.parentQuat)
          s.restWorldQuat.copy(s.parentQuat).multiply(restQuat)
          s.worldPos.sub(s.pivot).applyQuaternion(s.rotQuat).add(s.pivot)
          mesh.position.copy(s.worldPos)
          mesh.parent.worldToLocal(mesh.position)
          mesh.quaternion.copy(s.parentQuat).invert().multiply(s.rotQuat).multiply(s.restWorldQuat)
        } else {
          mesh.position.copy(restPos).sub(s.pivot).applyQuaternion(s.rotQuat).add(s.pivot)
          mesh.quaternion.copy(s.rotQuat).multiply(restQuat)
        }
      }
    }

    // Restore rest pose for any mesh whose rotation was cleared
    for (const mesh of prevTransformed) {
      if (!nextTransformed.has(mesh) && mesh.userData.restPosition && mesh.userData.restQuaternion) {
        mesh.position.copy(mesh.userData.restPosition)
        mesh.quaternion.copy(mesh.userData.restQuaternion)
      }
    }

    prevTransformedMeshesRef.current = nextTransformed
    nextTransformedMeshesRef.current = prevTransformed
  })
}
