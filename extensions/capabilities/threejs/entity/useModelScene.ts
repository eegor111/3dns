import { useCallback, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import {
  useStore,
  useEntityRegistry,
  hierarchyData,
  getSourceVertexColors,
  isEntityInactive,
  getEntitySurface,
  findNodeAndPath,
  getDescendantMeshIds,
  getLinkedEntityIds,
  getEntityIdsByStructure,
  perfRecord,
  perfSync
} from '@core/store'
import type { EntityVertexColors } from '@core/types'
import { useRenderStore } from '../renderStore'
import { applyLook } from '../look/lookMaterial'
import { toThreeSide, type EntityMaterials } from '../look/entityMaterials'
import { registerAuditScene } from '../meshAudit'
import { buildBvhInBackground } from '../bvh/buildBvh'

/** Applies a source's vertex colouring (integer attribute -> colour table) to a mesh's vertex colors */
function applyVertexColorsToMesh(mesh: THREE.Mesh, vertexColors: EntityVertexColors | null): boolean {
  if (!vertexColors || !mesh.geometry) return false
  const palette = vertexColors.table
  // GLTFLoader lowercases custom attribute names, so accept both spellings
  const attrs = mesh.geometry.attributes
  const tags = (attrs[vertexColors.attribute] || attrs[vertexColors.attribute.toLowerCase()]) as THREE.BufferAttribute
  const colors = attrs.color as THREE.BufferAttribute
  if (!tags || !colors) return false

  let modified = false
  const count = tags.count
  for (let i = 0; i < count; i++) {
    const rgb = palette[tags.getX(i)]
    if (rgb) {
      colors.setXYZ(i, rgb[0], rgb[1], rgb[2])
      modified = true
    }
  }
  if (modified) colors.needsUpdate = true
  return modified
}

interface UseModelSceneArgs {
  url: string
  sourceId: string
  fileEntityId?: string
  scene: THREE.Object3D
  hiddenIds: string[]
  inactiveRevision: number
  materials: EntityMaterials
}

/**
 * Indexes a loaded GLB scene into O(1) lookup maps, resolves per-mesh visibility,
 * assigns default materials, builds background BVH, publishes world bounds, and
 * applies vertex color palettes.
 */
export function useModelScene({
  url,
  sourceId,
  fileEntityId,
  scene,
  hiddenIds,
  inactiveRevision,
  materials
}: UseModelSceneArgs) {
  const paletteRevision = useEntityRegistry(state => state.paletteRevision)
  const setEntityBounds = useStore(state => state.setEntityBounds)

  const pointsMode = useRenderStore(state => state.pointsMode)
  const filterUnmapped = useRenderStore(state => state.filterUnmapped)
  const highlightUnmapped = useRenderStore(state => state.highlightUnmapped)

  const activeColorTable = useMemo(() => {
    void paletteRevision
    return getSourceVertexColors(sourceId)
  }, [paletteRevision, sourceId])

  // Pre-indexed mesh lookup maps for constant-time O(1) material updates
  const meshMapRef = useRef<Map<string, THREE.Mesh[]>>(new Map())
  const allMeshesRef = useRef<THREE.Mesh[]>([])

  // Let the mesh audit (meshAudit.ts) see this file's scene
  useEffect(() => registerAuditScene(url, scene), [url, scene])

  const {
    matcap,
    currentMatcapRef,
    defaultVertexColorMaterial,
    glassMaterial,
    clearMaterial,
    darkGlassMaterial,
    fallbackMaterialsRef,
    sharedPointsMaterial
  } = materials

  useEffect(() => {
    const perfStart = performance.now()
    const newMeshMap = new Map<string, THREE.Mesh[]>()
    const newAllMeshes: THREE.Mesh[] = []

    const addMeshToMap = (key: string, mesh: THREE.Mesh) => {
      let list = newMeshMap.get(key)
      if (!list) {
        list = []
        newMeshMap.set(key, list)
      }
      list.push(mesh)
    }

    const hiddenSet = new Set(hiddenIds)
    const isFileHidden = fileEntityId ? hiddenSet.has(fileEntityId) : false

    scene.traverse((child) => {
      // Cutaway ghosts and inverted-hull outlines are render helpers, not entities
      if (child.userData.isCutGhost || child.userData.isHullOutline) return

      // Crucial: Container groups and the root scene must ALWAYS remain visible!
      if (!(child instanceof THREE.Mesh)) {
        child.visible = true
        return
      }

      let rawName = child.userData.canonicalId || child.userData.name || child.name || ''

      if (child.userData.node === undefined) {
        // 1. Direct O(1) lookup via treeUtils index (handles canonicalId, exact name, and cleaned token)
        let match = findNodeAndPath(hierarchyData, rawName)

        // 2. Fallback for legacy GLBs where Three.js GLTFLoader wrapped a mesh with children into a Group
        if (!match && child.parent && !(child.parent instanceof THREE.Scene)) {
          const parentName = child.parent.userData?.canonicalId || child.parent.userData?.name || child.parent.name || ''
          if (parentName) {
            match = findNodeAndPath(hierarchyData, parentName)
            if (match) rawName = parentName
          }
        }

        child.userData.nodeId = match ? match.node.id : rawName
        child.userData.canonicalId = match ? match.node.id : (child.userData.canonicalId || rawName)
        child.userData.node = match ? match.node : null
        child.userData.path = match ? match.path : []
        child.userData.isUnmapped = !match
      }

      const canonicalId = child.userData.nodeId
      const pathNodes: { id: string }[] = child.userData.path || []
      const isInactive = canonicalId ? isEntityInactive(canonicalId) : false
      const isUnmapped = child.userData.isUnmapped

      // Visibility checks (strictly per-node and ancestor-based; never cross-toggles .l and .r)
      const isDirectlyHidden = hiddenSet.has(canonicalId) || (rawName ? hiddenSet.has(rawName) : false)
      const isAncestorHidden = pathNodes.some((ancestor) => hiddenSet.has(ancestor.id))

      // Visibility resolution for actual geometry meshes:
      if (isFileHidden) {
        child.visible = false
      } else if (isUnmapped && filterUnmapped && !highlightUnmapped) {
        // Automatically suppress phantom unmapped meshes so they don't remain as invisible click obstacles!
        child.visible = false
      } else if (isDirectlyHidden || isAncestorHidden) {
        child.visible = false
      } else if (isInactive) {
        child.visible = false
      } else {
        child.visible = true
      }

      newAllMeshes.push(child)
      if (canonicalId) addMeshToMap(canonicalId, child)
      if (rawName && rawName !== canonicalId) addMeshToMap(rawName, child)
      if (child.name && child.name !== canonicalId && child.name !== rawName) addMeshToMap(child.name, child)

      // Attach / toggle vertex points helper (reusing single shared PointsMaterial)
      if (pointsMode && child.visible) {
        if (!child.userData.pointsHelper) {
          const pts = new THREE.Points(child.geometry, sharedPointsMaterial)
          pts.raycast = () => {} // Points helper must never intercept raycasting
          child.add(pts)
          child.userData.pointsHelper = pts
        }
        child.userData.pointsHelper.visible = true
      } else if (child.userData.pointsHelper) {
        child.userData.pointsHelper.visible = false
      }

      // Material initialization ("One Material" Rule, with optional source-declared surface materials)
      const surfaceKind = canonicalId ? getEntitySurface(canonicalId) : null
      if (child.material && (!child.userData.materialFixed || child.userData.surfaceKind !== surfaceKind)) {
        let defaultMat: THREE.Material
        if (surfaceKind === 'glass') {
          defaultMat = glassMaterial
        } else if (surfaceKind === 'clear') {
          defaultMat = clearMaterial
        } else if (surfaceKind === 'dark-glass') {
          defaultMat = darkGlassMaterial
        } else {
          const hasVertexColors = !!(child.geometry?.hasAttribute('color') || child.geometry?.hasAttribute('COLOR_0'))
          if (hasVertexColors) {
            defaultMat = defaultVertexColorMaterial
          } else {
            const baseColor = child.material.color ? child.material.color : new THREE.Color(1, 1, 1)
            const hexKey = baseColor.getHexString()
            let cachedMat = fallbackMaterialsRef.current.get(hexKey)
            if (!cachedMat) {
              cachedMat = new THREE.MeshMatcapMaterial({
                matcap: currentMatcapRef.current ?? matcap,
                color: baseColor.clone(),
                vertexColors: false,
                side: toThreeSide(useRenderStore.getState().meshSide)
              })
              applyLook(cachedMat, 'context')
              fallbackMaterialsRef.current.set(hexKey, cachedMat)
            }
            defaultMat = cachedMat
          }
        }

        child.material = defaultMat
        child.userData.defaultMaterial = defaultMat
        child.userData.surfaceKind = surfaceKind
        child.userData.materialFixed = true
      }
    })

    meshMapRef.current = newMeshMap
    allMeshesRef.current = newAllMeshes
    perfRecord(`map meshes ${url.split('/').pop()}`, perfStart)
    // Vertex colours are applied by the palette effect below, only on load or palette change
  }, [
    scene,
    hiddenIds,
    inactiveRevision,
    matcap,
    currentMatcapRef,
    defaultVertexColorMaterial,
    glassMaterial,
    clearMaterial,
    darkGlassMaterial,
    fallbackMaterialsRef,
    sharedPointsMaterial,
    pointsMode,
    filterUnmapped,
    highlightUnmapped,
    fileEntityId,
    url
  ])

  // Click index (BVH): built in background workers, progress in the loading card. Once per loaded scene.
  useEffect(() => {
    void buildBvhInBackground(scene, url.split('/').pop() ?? url)
  }, [scene, url])

  // Publish this scene's world bounds (mapped meshes only, regardless of user visibility) once per load,
  // so the camera pivot can be kept inside the loaded entities. Runs after the mapping traversal above.
  useEffect(() => {
    const perfStart = performance.now()
    scene.updateMatrixWorld(true)
    const box = new THREE.Box3()
    const meshBox = new THREE.Box3()
    for (const mesh of allMeshesRef.current) {
      if (mesh.userData.isUnmapped) continue
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
      meshBox.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld)
      box.union(meshBox)
    }
    perfRecord(`scene bounds ${url.split('/').pop()}`, perfStart)
    if (box.isEmpty()) return
    setEntityBounds(url, {
      min: [box.min.x, box.min.y, box.min.z],
      max: [box.max.x, box.max.y, box.max.z]
    })
    return () => setEntityBounds(url, null)
  }, [scene, url, setEntityBounds])

  // Palette: walks every vertex, so run only on load or palette change (never on hide/show).
  // Declared after the mapping effect so allMeshesRef is filled when it runs.
  useEffect(() => {
    perfSync(`vertex palette ${url.split('/').pop()}`, () => {
      for (const mesh of allMeshesRef.current) {
        applyVertexColorsToMesh(mesh, activeColorTable)
      }
    })
  }, [scene, activeColorTable, url])

  // Resolve an entity id (mesh or folder) to this scene's meshes via the pre-indexed map.
  // With `linked`, entities sharing its group key (left + right copy) resolve too.
  const resolveEntityMeshes = useCallback((entityId: string | null, linked = false): Set<THREE.Mesh> => {
    const result = new Set<THREE.Mesh>()
    if (!entityId) return result
    const roots = linked && useStore.getState().linkEntities ? getLinkedEntityIds(entityId) : [entityId]
    const ids = [...roots]
    for (const root of roots) {
      const match = findNodeAndPath(hierarchyData, root)
      if (match) ids.push(...getDescendantMeshIds(match.node))
    }
    for (const id of ids) {
      const meshes = meshMapRef.current.get(id)
      if (meshes) {
        for (const m of meshes) result.add(m)
      }
    }
    return result
  }, [])

  // Resolve a structure key (and optional side) to this scene's meshes without linkEntities cross-talk
  const resolveStructureMeshes = useCallback((structureKey: string, side?: 'left' | 'right'): Set<THREE.Mesh> => {
    const result = new Set<THREE.Mesh>()
    for (const entityId of getEntityIdsByStructure(structureKey, side)) {
      for (const mesh of resolveEntityMeshes(entityId, false)) {
        result.add(mesh)
      }
    }
    return result
  }, [resolveEntityMeshes])

  return {
    meshMapRef,
    allMeshesRef,
    resolveEntityMeshes,
    resolveStructureMeshes
  }
}
