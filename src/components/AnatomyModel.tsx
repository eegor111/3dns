import { useGLTF } from '@react-three/drei'
import { useStore } from '../store/useStore'
import * as THREE from 'three'

export function AnatomyModel({ url, visible }: { url: string; visible: boolean }) {
  const { scene } = useGLTF(url)
  const { setTargetBounds } = useStore()
  
  if (!visible) return null
  
  const handleClick = (e: any) => {
    e.stopPropagation()
    const box = new THREE.Box3().setFromObject(e.object)
    const sphere = box.getBoundingSphere(new THREE.Sphere())
    setTargetBounds({
      center: [sphere.center.x, sphere.center.y, sphere.center.z],
      radius: sphere.radius
    })
  }
  
  return <primitive object={scene} onClick={handleClick} onPointerMissed={() => setTargetBounds(null)} />
}

// Preload the models so they don't stutter when toggled
useGLTF.preload('/models/nervous_system.glb')
useGLTF.preload('/models/skeletal_system.glb')
useGLTF.preload('/models/muscular_system.glb')
useGLTF.preload('/models/internal_organs.glb')
useGLTF.preload('/models/cardiovascular_system.glb')
useGLTF.preload('/models/lymphoid_organs.glb')
