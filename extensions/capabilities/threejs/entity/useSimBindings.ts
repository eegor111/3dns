import { useEffect, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import {
  getAllBindings,
  subscribeToBindings,
  getSimValue,
  getVariable
} from '@core/store'
import type { SimulationBinding } from '@core/types'

const WHITE_COLOR = new THREE.Color(1, 1, 1)

function unbindMesh(mesh: THREE.Mesh) {
  mesh.userData.isBound = false
  if (mesh.material === mesh.userData.boundMaterial) {
    mesh.material = mesh.userData.defaultMaterial || mesh.material
  }
  // Drop the binding-driven outline; the highlight ladder gives the mesh a regular one when it is next refreshed
  const hull = mesh.userData.hullOutline as THREE.Mesh | undefined
  if (hull && hull.material === mesh.userData.boundHull) hull.visible = false
  if (mesh.userData.boundHull) {
    mesh.userData.boundHull.dispose()
    delete mesh.userData.boundHull
    delete mesh.userData.boundHullKind
    delete mesh.userData.boundHullBase
  }
  if (mesh.userData.boundMaterial) {
    mesh.userData.boundMaterial.dispose()
    delete mesh.userData.boundMaterial
    delete mesh.userData.baseColor
  }
}

interface UseSimBindingsArgs {
  scene: THREE.Object3D
  hiddenIds: string[]
  inactiveRevision: number
  boundMeshesSetRef: React.MutableRefObject<Set<THREE.Mesh>>
  resolveStructureMeshes: (structureKey: string, side?: 'left' | 'right') => Set<THREE.Mesh>
  refreshMeshMaterial: (mesh: THREE.Mesh) => void
}

/**
 * Reconciles simulation variable bindings targeting meshes in this scene and
 * drives their visual channels (brightness) each frame, plus the hover/selection outline of bound meshes.
 */
export function useSimBindings({
  scene,
  hiddenIds,
  inactiveRevision,
  boundMeshesSetRef,
  resolveStructureMeshes,
  refreshMeshMaterial
}: UseSimBindingsArgs) {
  const boundMeshGroupsRef = useRef<{ binding: SimulationBinding; meshes: THREE.Mesh[] }[]>([])
  const [bindingRevision, setBindingRevision] = useState(0)

  // Keep bindings in sync with global binding registry changes
  useEffect(() => {
    return subscribeToBindings(() => {
      setBindingRevision(r => r + 1)
    })
  }, [])

  // Reconcile simulation bindings targeting structures loaded in this scene
  useEffect(() => {
    const activeBindings = getAllBindings()
    const newBoundMeshes = new Set<THREE.Mesh>()
    const groups: { binding: SimulationBinding; meshes: THREE.Mesh[] }[] = []

    for (const binding of activeBindings) {
      const meshesSet = resolveStructureMeshes(binding.structureKey, binding.side)
      const meshes = Array.from(meshesSet)
      if (meshes.length > 0) {
        groups.push({ binding, meshes })
        for (const mesh of meshes) {
          newBoundMeshes.add(mesh)
          mesh.userData.isBound = true
          if (!mesh.userData.boundMaterial) {
            const baseMat = mesh.userData.defaultMaterial || mesh.material
            const boundMat = baseMat.clone()
            const baseColor = baseMat.color ? baseMat.color.clone() : new THREE.Color(1, 1, 1)
            boundMat.color = baseColor.clone()
            mesh.userData.baseColor = baseColor
            mesh.userData.boundMaterial = boundMat
          }
        }
      }
    }

    // Unbind meshes that are no longer bound in this system
    for (const oldMesh of boundMeshesSetRef.current) {
      if (!newBoundMeshes.has(oldMesh)) {
        unbindMesh(oldMesh)
      }
    }

    boundMeshesSetRef.current = newBoundMeshes
    boundMeshGroupsRef.current = groups

    // Apply materials to all affected meshes
    for (const mesh of newBoundMeshes) {
      refreshMeshMaterial(mesh)
    }

    return () => {
      for (const mesh of newBoundMeshes) {
        unbindMesh(mesh)
      }
    }
    // Re-run only when bindings or the drawn mesh set change. Hover, selection and marks are applied by the
    // highlight effect; re-running here on every render disposed and re-cloned bound materials.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bindingRevision, scene, hiddenIds, inactiveRevision])

  // Apply simulation variable bindings to 3D visual channels (brightness first) each frame
  useFrame(() => {
    const boundGroups = boundMeshGroupsRef.current
    if (boundGroups.length === 0) return

    for (let i = 0; i < boundGroups.length; i++) {
      const { binding, meshes } = boundGroups[i]
      if (meshes.length === 0) continue

      const val = getSimValue(binding.variableId) ?? getVariable(binding.variableId)?.defaultValue ?? 0
      const [minVal, maxVal] = binding.valueRange
      const span = maxVal - minVal
      const t = span === 0 ? 0.5 : THREE.MathUtils.clamp((val - minVal) / span, 0, 1)

      if (binding.channel === 'brightness') {
        const outMin = binding.outputRange?.[0] ?? 0.4
        const outMax = binding.outputRange?.[1] ?? 2.0
        const brightness = outMin + t * (outMax - outMin)

        for (let j = 0; j < meshes.length; j++) {
          const m = meshes[j]
          const boundMat = m.userData.boundMaterial
          if (boundMat && boundMat.color) {
            const base = m.userData.baseColor || WHITE_COLOR
            boundMat.color.r = base.r * brightness
            boundMat.color.g = base.g * brightness
            boundMat.color.b = base.b * brightness
          }
          // Hover/selection outline follows the same value: dim and thin when quiet, full and thick when high
          const hullMat = m.userData.boundHull as THREE.ShaderMaterial | undefined
          const hullBase = m.userData.boundHullBase as THREE.ShaderMaterial | undefined
          if (hullMat && hullBase) {
            const strength = 0.2 + 0.8 * t
            hullMat.uniforms.uColor.value.copy(hullBase.uniforms.uColor.value).multiplyScalar(strength)
            hullMat.uniforms.uThickness.value = hullBase.uniforms.uThickness.value * (0.5 + t)
          }
        }
      }
    }
  })
}
