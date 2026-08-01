import { useGLTF } from '@react-three/drei'
import { useStore } from '../store/useStore'
import { useEffect } from 'react'
import * as THREE from 'three'

export function AnatomyModel({ url, visible }: { url: string; visible: boolean }) {
  const { scene } = useGLTF(url)
  const { setTargetCentroid } = useStore()

  // Update materials to receive light and SSAO perfectly without destroying original colors
  useEffect(() => {
    scene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh
        mesh.castShadow = true
        mesh.receiveShadow = true
        
        if (mesh.material) {
          // GLTFLoader typically creates MeshStandardMaterial
          const mat = mesh.material as THREE.MeshStandardMaterial
          mat.roughness = 0.8 // High roughness looks good for anatomy
          mat.side = THREE.DoubleSide
          mat.needsUpdate = true
        }
      }
    })
  }, [scene])
  
  if (!visible) return null
  
  const handleClick = (e: any) => {
    e.stopPropagation()
    const box = new THREE.Box3().setFromObject(e.object)
    const center = new THREE.Vector3()
    box.getCenter(center)
    setTargetCentroid([center.x, center.y, center.z])
  }
  
  return <primitive object={scene} onClick={handleClick} onPointerMissed={() => setTargetCentroid(null)} />
}

// Preload the models so they don't stutter when toggled
useGLTF.preload('/models/nervous_system.glb')
useGLTF.preload('/models/skeletal_system.glb')
useGLTF.preload('/models/muscular_system.glb')
useGLTF.preload('/models/internal_organs.glb')
useGLTF.preload('/models/cardiovascular_system.glb')
useGLTF.preload('/models/lymphoid_organs.glb')
