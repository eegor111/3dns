import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useStore } from '../store/useStore'

/** Padding applied to a target's radius when framing it (also used to predict the fly-in distance) */
export const FRAME_PADDING = 1.5

export function CameraController() {
  const targetBounds = useStore(state => state.targetBounds)
  const entityBounds = useStore(state => state.entityBounds)
  const { camera, controls } = useThree()

  // Keep the orbit pivot (target) inside the union of loaded entity bounds; the camera itself stays free
  useEffect(() => {
    if (!controls || typeof (controls as any).setBoundary !== 'function') return
    const box = new THREE.Box3()
    for (const b of Object.values(entityBounds)) {
      box.union(new THREE.Box3(new THREE.Vector3(...b.min), new THREE.Vector3(...b.max)))
    }
    ;(controls as any).setBoundary(box.isEmpty() ? undefined : box)
  }, [controls, entityBounds])

  useEffect(() => {
    if (targetBounds && controls) {
      const center = new THREE.Vector3(...targetBounds.center)

      // multiplying radius by 1.5 adds comfortable padding.
      const paddingRadius = targetBounds.radius * FRAME_PADDING

      if (controls && typeof (controls as any).fitToSphere === 'function') {
        // dynamically fit the sphere comfortably into the viewport,
        // automatically handling window resizing and aspect ratios.
        const sphere = new THREE.Sphere(center, paddingRadius)
        ;(controls as any).fitToSphere(sphere, true)
      } else {
        // Fallback naive calculation for other controllers
        const fov = (camera as THREE.PerspectiveCamera).fov * (Math.PI / 180)
        const distance = Math.abs(paddingRadius / Math.sin(fov / 2))
        const direction = camera.position.clone().sub(center).normalize()
        if (direction.lengthSq() < 0.001) direction.set(0, 0, 1)
        const targetCamPos = center.clone().add(direction.multiplyScalar(distance))
        
        camera.position.copy(targetCamPos)
        // @ts-expect-error controls is loosely typed
        if (controls.target) controls.target.copy(center)
        // @ts-expect-error
        if (controls.update) controls.update()
      }
    }
  }, [targetBounds, camera, controls])

  return null
}
