import React, { Suspense, useEffect } from 'react'
import { useGLTF, useMatcapTexture } from '@react-three/drei'
import { useStore } from '../store/useStore'
import { hierarchyData } from '../store/entityRegistry'
import * as THREE from 'three'

// The monolithic component that loads an entire system (e.g., Visceral_systems.glb) at once
const MonolithicSystem = ({ url, hiddenIds }: { url: string, hiddenIds: string[] }) => {
  const { scene } = useGLTF(url)
  const setTargetBounds = useStore(state => state.setTargetBounds)
  const setSelectedNodeId = useStore(state => state.setSelectedNodeId)
  const setHoveredNodeId = useStore(state => state.setHoveredNodeId)
  
  // 64 is a safe, guaranteed integer index for a soft, neutral clay MatCap in the repository
  const [matcap] = useMatcapTexture(64, 1024)

  useEffect(() => {
    scene.traverse((child: any) => {
      // Three.js GLTFLoader sanitizes child.name (replaces spaces with underscores), 
      // but preserves the exact original Blender name in child.userData.name!
      const originalName = child.userData.name || child.name;
      
      if (hiddenIds.includes(originalName)) {
        child.visible = false
      } else {
        child.visible = true
      }
      
      if (child.isMesh && child.material) {
        const hasVertexColors = !!(child.geometry?.hasAttribute('color') || child.geometry?.hasAttribute('COLOR_0'))
        
        // CRITICAL FIX: If the mesh has vertex colors, the base color MUST be pure white 
        // so it doesn't darken the vertex colors via multiplication.
        // But if it lacks vertex colors, we MUST preserve Blender's original base color (e.g., Yellow for nerves)
        const baseColor = hasVertexColors 
          ? new THREE.Color(1, 1, 1) 
          : (child.material.color || new THREE.Color(1, 1, 1))

        if (!child.userData.materialFixed) {
          child.material = new THREE.MeshMatcapMaterial({
            matcap: matcap,
            color: baseColor,
            vertexColors: hasVertexColors,
            side: THREE.DoubleSide
          })
          child.userData.materialFixed = true
        }
      }
    })
  }, [scene, hiddenIds, matcap])

  const handleClick = (e: any) => {
    e.stopPropagation()
    const objectName = e.object.userData.name || e.object.name
    setSelectedNodeId(objectName)

    const box = new THREE.Box3().setFromObject(e.object)
    const sphere = box.getBoundingSphere(new THREE.Sphere())
    setTargetBounds({
      center: [sphere.center.x, sphere.center.y, sphere.center.z],
      radius: sphere.radius
    })
  }

  const handlePointerOver = (e: any) => {
    e.stopPropagation()
    const objectName = e.object.userData.name || e.object.name
    setHoveredNodeId(objectName)
  }

  const handlePointerOut = (e: any) => {
    e.stopPropagation()
    setHoveredNodeId(null)
  }

  return (
    <primitive 
      object={scene} 
      onClick={handleClick} 
      onPointerOver={handlePointerOver}
      onPointerOut={handlePointerOut}
      onPointerMissed={() => {
        setTargetBounds(null)
        setSelectedNodeId(null)
      }} 
    />
  )
}

export function EntityRenderer({ visible = true }: { visible?: boolean }) {
  const hiddenNodeIds = useStore(state => state.hiddenNodeIds)
  const visibleSystems = useStore(state => state.visibleSystems)
  
  if (!visible) return null;

  // Filter root systems based on the user's Settings toggles
  const activeSystems = hierarchyData.children.filter((sys: any) => {
    return visibleSystems[sys.id] !== undefined 
      ? visibleSystems[sys.id] 
      : sys.name.toLowerCase().includes('nervous')
  })

  return (
    <group>
      {activeSystems.map((sys: any) => {
        // Construct the monolithic URL: e.g., "Visceral systems" -> "/models/Visceral_systems.glb"
        const safeName = sys.name.replace(/[^a-zA-Z0-9 _-]/g, '_').trim()
        const url = encodeURI(`/models/${safeName}.glb`)
        
        return (
          <Suspense key={sys.id} fallback={null}>
            <MonolithicSystem url={url} hiddenIds={hiddenNodeIds} />
          </Suspense>
        )
      })}
    </group>
  )
}
