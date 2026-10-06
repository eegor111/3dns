import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useStore } from '../store/useStore'

export function CameraController() {
  const { targetBounds } = useStore()
  const { camera, controls } = useThree()

  useEffect(() => {
    if (targetBounds && controls) {
      const center = new THREE.Vector3(...targetBounds.center)

      // Calculate distance needed to fit radius in 2/3 of the view
      const effectiveRadius = targetBounds.radius * 1.5

      // @ts-expect-error fov exists on PerspectiveCamera
      const fov = camera.fov * (Math.PI / 180)
      const distance = Math.abs(effectiveRadius / Math.sin(fov / 2))

      // Move camera back along the vector from the center to its current position
      const direction = camera.position.clone().sub(center).normalize()
      if (direction.lengthSq() < 0.001) direction.set(0, 0, 1)

      // Instantly move the camera and target, then let go
      camera.position.copy(center.clone().add(direction.multiplyScalar(distance)))
      // @ts-expect-error controls is loosely typed
      controls.target.copy(center)
      // @ts-expect-error
      controls.update()
    }
  }, [targetBounds, camera, controls])

  return null
}
