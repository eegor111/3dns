import React, { Suspense, useEffect, Component, useRef } from 'react'
import { useGLTF } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import {
  useStore,
  useEntityRegistry,
  getActiveEntityFiles
} from '@core/store'
import { useRenderStore } from './renderStore'
import { timeGltfParse } from './perfHelpers'
import { useEntityMaterials } from './look/entityMaterials'
import { useModelScene } from './entity/useModelScene'
import { useEntityHighlight } from './entity/useEntityHighlight'
import { useSimBindings } from './entity/useSimBindings'
import { useEntityTransforms } from './entity/useEntityTransforms'
import { useCutaway } from './entity/useCutaway'

class ModelErrorBoundary extends Component<{ children: React.ReactNode }, { hasError: boolean }> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false }
  }
  static getDerivedStateFromError() {
    return { hasError: true }
  }
  componentDidCatch(error: Error) {
    console.warn('Skipping model render (GLB likely not exported yet):', error.message)
  }
  render() {
    if (this.state.hasError) return null
    return this.props.children
  }
}

/** One model file from one source; `fileEntityId` is the entity the file draws as a whole, if declared */
const ModelFile = ({ url, sourceId, fileEntityId, hiddenIds }: { url: string, sourceId: string, fileEntityId?: string, hiddenIds: string[] }) => {
  const { scene } = useGLTF(url, true, true, timeGltfParse)
  const setTargetBounds = useStore(state => state.setTargetBounds)
  const setSelectedNodeId = useStore(state => state.setSelectedNodeId)
  const setHoveredNodeId = useStore(state => state.setHoveredNodeId)
  const inactiveRevision = useEntityRegistry(state => state.inactiveRevision)

  const filterUnmapped = useRenderStore(state => state.filterUnmapped)
  const highlightUnmapped = useRenderStore(state => state.highlightUnmapped)

  const boundMeshesSetRef = useRef<Set<THREE.Mesh>>(new Set())
  const materials = useEntityMaterials(boundMeshesSetRef)

  const {
    meshMapRef,
    allMeshesRef,
    resolveEntityMeshes,
    resolveStructureMeshes
  } = useModelScene({
    url,
    sourceId,
    fileEntityId,
    scene,
    hiddenIds,
    inactiveRevision,
    materials
  })

  const { prevSelectedMeshesRef, refreshMeshMaterial } = useEntityHighlight({
    materials,
    allMeshesRef,
    resolveEntityMeshes
  })

  useSimBindings({
    scene,
    hiddenIds,
    inactiveRevision,
    boundMeshesSetRef,
    resolveStructureMeshes,
    refreshMeshMaterial
  })

  useEntityTransforms(meshMapRef)

  const { isCutAway } = useCutaway({
    url,
    allMeshesRef,
    prevSelectedMeshesRef,
    resolveEntityMeshes,
    refreshMeshMaterial,
    syncCutClipping: materials.syncCutClipping
  })

  const pointerDownPosRef = useRef<{ x: number, y: number } | null>(null)
  useEffect(() => {
    const handleGlobalPointerDown = (e: PointerEvent) => {
      pointerDownPosRef.current = { x: e.clientX, y: e.clientY }
    }
    window.addEventListener('pointerdown', handleGlobalPointerDown)
    return () => window.removeEventListener('pointerdown', handleGlobalPointerDown)
  }, [])

  const isDragGesture = (e: { clientX: number, clientY: number }) => {
    if (!pointerDownPosRef.current) return false
    const dx = e.clientX - pointerDownPosRef.current.x
    const dy = e.clientY - pointerDownPosRef.current.y
    return Math.hypot(dx, dy) > 5
  }

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    // 1. Ignore clicks on invisible meshes or filtered phantom meshes before stopping propagation
    if (!e.object.visible) return
    if (filterUnmapped && e.object.userData.isUnmapped && !highlightUnmapped) return
    if (isCutAway(e)) return

    e.stopPropagation()

    // 2. Ignore if pointer moved > 5 pixels (drag gesture)
    if (isDragGesture(e)) return

    const objectName = e.object.userData.canonicalId || e.object.userData.nodeId || e.object.userData.name || e.object.name
    setSelectedNodeId(objectName)

    const box = new THREE.Box3().setFromObject(e.object)
    const sphere = box.getBoundingSphere(new THREE.Sphere())
    setTargetBounds({
      center: [sphere.center.x, sphere.center.y, sphere.center.z],
      radius: sphere.radius
    })
  }

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    if (useRenderStore.getState().cameraMoving) return
    if (!e.object.visible) return
    if (filterUnmapped && e.object.userData.isUnmapped && !highlightUnmapped) return
    const objectName = e.object.userData.canonicalId || e.object.userData.nodeId || e.object.userData.name || e.object.name
    if (isCutAway(e)) {
      // Release a stale hover; whatever lies behind gets the event next
      if (useStore.getState().hoveredNodeId === objectName) setHoveredNodeId(null)
      return
    }
    e.stopPropagation()
    if (useStore.getState().hoveredNodeId !== objectName) {
      setHoveredNodeId(objectName)
    }
  }

  const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    const objectName = e.object.userData.canonicalId || e.object.userData.nodeId || e.object.userData.name || e.object.name
    if (useStore.getState().hoveredNodeId === objectName) {
      setHoveredNodeId(null)
    }
  }

  const handlePointerMissed = (e: MouseEvent) => {
    // If dragging in empty space, do NOT clear selection!
    if (isDragGesture(e)) return
    setTargetBounds(null)
    setSelectedNodeId(null)
  }

  // Plain group, not drei's <Bvh>: the click index is built in background workers (bvh/buildBvh.ts).
  // raycaster.firstHitOnly is still set by the <Bvh> around the other scenes in Viewport3D.
  return (
    <group>
      <primitive
        object={scene}
        onClick={handleClick}
        onPointerOver={handlePointerOver}
        onPointerMove={handlePointerOver}
        onPointerOut={handlePointerOut}
        onPointerMissed={handlePointerMissed}
      />
    </group>
  )
}

export function EntityRenderer({ visible = true }: { visible?: boolean }) {
  // Re-render whenever sources register, unregister, or change which files they want drawn
  useEntityRegistry(state => state.revision)
  const hiddenNodeIds = useStore(state => state.hiddenNodeIds)

  if (!visible) return null

  return (
    <group>
      {getActiveEntityFiles().map(file => (
        <ModelErrorBoundary key={file.url}>
          <Suspense fallback={null}>
            <ModelFile url={file.url} sourceId={file.sourceId} fileEntityId={file.entityId} hiddenIds={hiddenNodeIds} />
          </Suspense>
        </ModelErrorBoundary>
      ))}
    </group>
  )
}
