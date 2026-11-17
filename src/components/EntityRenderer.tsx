import React, { Suspense, useEffect, Component, useRef, useMemo, useState } from 'react'
import { Bvh, useGLTF, useMatcapTexture } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useStore } from '../store/useStore'
import { useRenderStore } from '../store/renderStore'
import { hierarchyData, systemUrls, isSystemVisible } from '../store/entityRegistry'
import { findNodeAndPath, getDescendantMeshIds } from '../utils/treeUtils'
import { getLinkedEntityIds, getEntityIdsByStructure } from '../store/entityLinks'
import { resolveColorArray, applyPaletteToMesh } from '../services/paletteService'
import { getAllBindings, subscribeToBindings, type SimulationBinding } from '../store/bindingRegistry'
import { getSimValue, getVariable } from '../store/variableRegistry'
import * as THREE from 'three'

import { FRAME_PADDING } from './CameraController'
import {
  applyLook, setLookTint,
  HIGHLIGHT_SELECT_LAYER, HIGHLIGHT_HOVER_LAYER, HIGHLIGHT_SELECT_COLOR, HIGHLIGHT_HOVER_COLOR, HIGHLIGHT_MARKED_COLOR
} from './look/lookMaterial'

// Same source drei's useMatcapTexture reads from; used to swap matcaps at runtime without suspending
const MATCAP_LIST_URL = 'https://cdn.jsdelivr.net/gh/pmndrs/drei-assets@master/matcaps.json'
const MATCAP_ROOT = 'https://rawcdn.githack.com/emmelleppi/matcaps/9b36ccaaf0a24881a39062d05566c9e92be4aa0d/1024'
// The list is an object keyed "0".."640" -> file hash
let matcapListPromise: Promise<Record<string, string>> | null = null
const loadMatcapList = () => (matcapListPromise ??= fetch(MATCAP_LIST_URL).then(r => r.json()).catch(() => {
  matcapListPromise = null
  return {}
}))

const WHITE_COLOR = new THREE.Color(1, 1, 1)

/** Which cutaway mechanism is running (see docs/VIEWPORT_VISIBILITY.md) */
type CutMode = 'isolate' | 'plane'

/**
 * Per loaded model (keyed by GLB url): does it currently draw any mesh of the Explorer-hovered entity?
 * Hover isolate runs only if at least one model does, so hovering something hidden, toggled off or
 * not loaded leaves the view alone. Each model writes its own entry every frame (one frame of lag at most).
 */
const previewVisibleBySource = new Map<string, boolean>()

// 'front' culls inner walls (open sheets/tubes show holes, see ZANATOMY_QUIRKS.md 3.2); 'double' renders both
const toThreeSide = (side: 'front' | 'double'): THREE.Side => side === 'double' ? THREE.DoubleSide : THREE.FrontSide

// Distance at which CameraControls.fitToSphere frames a sphere (mirrors camera-controls' getDistanceToFitSphere)
const getFitDistance = (camera: THREE.PerspectiveCamera, radius: number): number => {
  const vFov = THREE.MathUtils.degToRad(camera.getEffectiveFOV())
  const hFov = Math.atan(Math.tan(vFov * 0.5) * camera.aspect) * 2
  const fov = camera.aspect > 1 ? vFov : hFov
  return radius / Math.sin(fov * 0.5)
}

class ModelErrorBoundary extends Component<{children: React.ReactNode}, {hasError: boolean}> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(_error: any) {
    return { hasError: true };
  }
  componentDidCatch(error: any, _errorInfo: any) {
    console.warn("Skipping model render (GLB likely not exported yet):", error.message);
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

const MonolithicSystem = ({ url, hiddenIds, chunkMode, systemId }: { url: string, hiddenIds: string[], chunkMode: 'core' | 'anatomical', systemId: string }) => {
  const { scene } = useGLTF(url)
  const setTargetBounds = useStore(state => state.setTargetBounds)
  const selectedNodeId = useStore(state => state.selectedNodeId)
  const setSelectedNodeId = useStore(state => state.setSelectedNodeId)
  const hoveredNodeId = useStore(state => state.hoveredNodeId)
  const setHoveredNodeId = useStore(state => state.setHoveredNodeId)
  const markedEntityIds = useStore(state => state.markedEntityIds)
  const linkEntities = useStore(state => state.linkEntities)
  const colorMode = useStore(state => state.colorMode)
  const customPalette = useStore(state => state.customPalette)

  const activeColorTable = useMemo(() => {
    return resolveColorArray(colorMode, customPalette)
  }, [colorMode, customPalette])

  // Render settings (core render store)
  const wireframeMode = useRenderStore(state => state.wireframeMode)
  const pointsMode = useRenderStore(state => state.pointsMode)
  const filterUnmapped = useRenderStore(state => state.filterUnmapped)
  const highlightUnmapped = useRenderStore(state => state.highlightUnmapped)
  const meshSide = useRenderStore(state => state.meshSide)
  const cutawayEnabled = useRenderStore(state => state.cutawayEnabled)
  const cutawayGhostOpacity = useRenderStore(state => state.cutawayGhostOpacity)
  const cutawayGhostColor = useRenderStore(state => state.cutawayGhostColor)
  const cutawayGhostFullAt = useRenderStore(state => state.cutawayGhostFullAt)
  const cutawayGhostGoneAt = useRenderStore(state => state.cutawayGhostGoneAt)
  const targetBounds = useStore(state => state.targetBounds)
  const highlightFill = useRenderStore(state => state.highlightFill)
  const highlightTint = useRenderStore(state => state.highlightTint)
  const matcapId = useRenderStore(state => state.matcapId)

  // Boot matcap (suspends once on load); later changes are swapped in place, see below.
  // 64 is the default: a soft, neutral clay MatCap.
  const [bootMatcapId] = useState(() => useRenderStore.getState().matcapId)
  const [matcap] = useMatcapTexture(bootMatcapId, 1024)
  // The matcap currently on the materials (boot texture until a swap lands)
  const currentMatcapRef = useRef<THREE.Texture | null>(null)

  // Shared default material for all vertex-colored anatomy meshes ("One Material" Rule)
  const defaultVertexColorMaterial = useMemo(() => {
    const mat = new THREE.MeshMatcapMaterial({
      matcap: matcap,
      color: new THREE.Color(1, 1, 1),
      vertexColors: true,
      side: THREE.FrontSide // Synced from the meshSide setting below
    })
    applyLook(mat, 'context')
    return mat
  }, [matcap])

  // Cache for any non-vertex-color fallback materials keyed by hex color
  const fallbackMaterialsRef = useRef<Map<string, THREE.MeshMatcapMaterial>>(new Map())

  // Shared PointsMaterial for vertex inspection mode
  const sharedPointsMaterial = useMemo(() => new THREE.PointsMaterial({
    size: 4,
    sizeAttenuation: false,
    color: 0x00ffff
  }), [])

  // Dedicated highlight materials. They keep vertex colors so the fill can be solid (tint mix 1,
  // the classic neon look), a tint over the entity's own color, or none (contour lines only).
  const hoverMaterial = useMemo(() => {
    const mat = new THREE.MeshMatcapMaterial({
      matcap: matcap,
      color: new THREE.Color(1, 1, 1),
      vertexColors: true,
      side: THREE.FrontSide
    })
    applyLook(mat, 'focus')
    setLookTint(mat, HIGHLIGHT_HOVER_COLOR, 1) // Neon Flame Red
    return mat
  }, [matcap])

  const selectMaterial = useMemo(() => {
    const mat = new THREE.MeshMatcapMaterial({
      matcap: matcap,
      color: new THREE.Color(1, 1, 1),
      vertexColors: true,
      side: THREE.FrontSide
    })
    applyLook(mat, 'focus')
    setLookTint(mat, HIGHLIGHT_SELECT_COLOR, 1) // Netrunner Electric Cyan
    return mat
  }, [matcap])

  const markedMaterial = useMemo(() => {
    const mat = new THREE.MeshMatcapMaterial({
      matcap: matcap,
      color: new THREE.Color(1, 1, 1),
      vertexColors: true,
      side: THREE.FrontSide
    })
    applyLook(mat, 'focus')
    setLookTint(mat, HIGHLIGHT_MARKED_COLOR, 0.72) // Warm gold tint over vertex colors
    return mat
  }, [matcap])

  // Highlight fill: tint uniforms only, no recompile
  useEffect(() => {
    const mix = highlightFill === 'solid' ? 1 : highlightFill === 'tint' ? highlightTint : 0
    setLookTint(selectMaterial, HIGHLIGHT_SELECT_COLOR, mix)
    setLookTint(hoverMaterial, HIGHLIGHT_HOVER_COLOR, mix)
    setLookTint(markedMaterial, HIGHLIGHT_MARKED_COLOR, highlightFill === 'none' ? 0 : Math.min(mix, 0.75))
  }, [highlightFill, highlightTint, selectMaterial, hoverMaterial, markedMaterial])

  // Neon yellow wireframe material to visually flag phantom / unmapped meshes
  const unmappedMaterial = useMemo(() => new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FFEA00'), // Alert Yellow
    wireframe: true,
    side: THREE.DoubleSide
  }), [])

  // --- View cutaway: two separate mechanisms (rules: docs/VIEWPORT_VISIBILITY.md) ---
  // Hover isolate (Explorer row hover): the hovered entity and the selection stay solid,
  // every other mesh ghosts whole. No plane.
  // Plane cutaway (selection, no Explorer hover): a plane through the camera pivot, facing the
  // camera. Opaque materials keep only what lies beyond the plane; a ghost child renders the
  // camera-side part translucent. Selected (focus) meshes are exempt.
  // In both, meshes whose bounding sphere contains the camera are hidden.
  const cutPlane = useMemo(() => new THREE.Plane(), [])
  const ghostPlane = useMemo(() => new THREE.Plane(), [])

  // Flat unlit transparency: no matcap shading, cheapest possible shader (color/opacity synced from settings)
  const ghostMaterial = useMemo(() => new THREE.MeshBasicMaterial({
    side: THREE.FrontSide,
    transparent: true,
    depthWrite: false,
    clippingPlanes: [ghostPlane]
  }), [ghostPlane])

  // Hover isolate ghost: the same flat look, on whole meshes (never clipped)
  const isolateGhostMaterial = useMemo(() => new THREE.MeshBasicMaterial({
    side: THREE.FrontSide,
    transparent: true,
    depthWrite: false
  }), [])

  // Material.visible = false skips rendering without touching mesh.visible (which mirrors hiddenNodeIds)
  const cutHiddenMaterial = useMemo(() => new THREE.MeshBasicMaterial({ visible: false }), [])

  const cutActiveRef = useRef(false)

  // Pre-indexed mesh lookup maps for constant-time O(1) material updates
  const meshMapRef = useRef<Map<string, THREE.Mesh[]>>(new Map())
  const allMeshesRef = useRef<THREE.Mesh[]>([])
  const prevHoveredMeshesRef = useRef<Set<THREE.Mesh>>(new Set())
  const prevSelectedMeshesRef = useRef<Set<THREE.Mesh>>(new Set())
  const prevMarkedMeshesRef = useRef<Set<THREE.Mesh>>(new Set())
  const boundMeshGroupsRef = useRef<{ binding: SimulationBinding; meshes: THREE.Mesh[] }[]>([])
  const boundMeshesSetRef = useRef<Set<THREE.Mesh>>(new Set())

  const pointerDownPosRef = useRef<{ x: number, y: number } | null>(null)

  useEffect(() => {
    const handleGlobalPointerDown = (e: PointerEvent) => {
      pointerDownPosRef.current = { x: e.clientX, y: e.clientY }
    }
    window.addEventListener('pointerdown', handleGlobalPointerDown)
    return () => window.removeEventListener('pointerdown', handleGlobalPointerDown)
  }, [])

  // Expose an interactive diagnostic audit command to the browser console: window.__inspectMeshes()
  useEffect(() => {
    (window as any).__inspectMeshes = () => {
      const report: any[] = []
      let total = 0
      let unmapped = 0
      let visibleCount = 0

      scene.traverse((child: any) => {
        if (child.isMesh && !child.userData.isCutGhost) {
          total++
          const isUnmapped = child.userData.isUnmapped
          if (isUnmapped) unmapped++
          if (child.visible) visibleCount++

          report.push({
            name: child.userData.canonicalId || child.userData.name || child.name || '(unnamed)',
            nodeId: child.userData.nodeId || '(none)',
            status: isUnmapped ? '⚠️ UNMAPPED PHANTOM' : '✅ MAPPED',
            visible: child.visible,
            vertices: child.geometry?.attributes?.position?.count || 0,
            triangles: child.geometry?.index ? child.geometry.index.count / 3 : 0
          })
        }
      })

      console.log(`%c=== 3DNS MESH & PHANTOM AUDIT ===`, 'color:#00ffff; font-weight:bold; font-size:14px;')
      console.log(`Total Meshes: ${total} | Mapped: ${total - unmapped} | Unmapped (Phantom): ${unmapped} | Visible: ${visibleCount}`)
      console.table(report)
      return { total, mapped: total - unmapped, unmapped, visibleCount, meshes: report }
    }
  }, [scene])

  useEffect(() => {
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
    const isSystemHidden = hiddenSet.has(systemId)

    scene.traverse((child: any) => {
      // Cutaway ghost children are render helpers, not entities; their visibility is driven per frame
      if (child.userData.isCutGhost) return

      // Crucial: Container groups and the root scene must ALWAYS remain visible!
      if (!child.isMesh) {
        child.visible = true
        return
      }

      let rawName = child.userData.canonicalId || child.userData.name || child.name || ''

      if (child.userData.node === undefined) {
        // 1. Direct O(1) lookup via treeUtils index (handles canonicalId, exact name, and cleaned token)
        let match = findNodeAndPath(hierarchyData, rawName)

        // 2. Fallback for legacy GLBs where Three.js GLTFLoader wrapped a mesh with children into a Group
        if (!match && child.parent && !child.parent.isScene) {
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
      const node = child.userData.node
      const pathNodes = child.userData.path || []
      const isDetailMesh = node?.lock === 'detail' || node?.chunk === 'detail'
      const isUnmapped = child.userData.isUnmapped

      // Visibility checks (strictly per-node and ancestor-based; never cross-toggles .l and .r)
      const isDirectlyHidden = hiddenSet.has(canonicalId) || (rawName ? hiddenSet.has(rawName) : false)
      const isAncestorHidden = pathNodes.some((ancestor: any) => hiddenSet.has(ancestor.id))

      // Visibility resolution for actual geometry meshes:
      if (isSystemHidden) {
        child.visible = false
      } else if (isUnmapped && filterUnmapped && !highlightUnmapped) {
        // Automatically suppress phantom unmapped meshes so they don't remain as invisible click obstacles!
        child.visible = false
      } else if (isDirectlyHidden || isAncestorHidden) {
        child.visible = false
      } else if (chunkMode === 'core' && isDetailMesh) {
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

        // Material initialization ("One Material" Rule: share a single material instance across vertex-colored meshes)
        if (child.material && !child.userData.materialFixed) {
          const hasVertexColors = !!(child.geometry?.hasAttribute('color') || child.geometry?.hasAttribute('COLOR_0'))

          let defaultMat: THREE.MeshMatcapMaterial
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

          child.material = defaultMat
          child.userData.defaultMaterial = defaultMat
          child.userData.materialFixed = true
        }
    })

    meshMapRef.current = newMeshMap
    allMeshesRef.current = newAllMeshes

    // Apply active color palette to all loaded meshes with _tissue_id attributes
    for (const mesh of newAllMeshes) {
      applyPaletteToMesh(mesh, activeColorTable)
    }
  }, [scene, hiddenIds, chunkMode, matcap, defaultVertexColorMaterial, sharedPointsMaterial, pointsMode, filterUnmapped, highlightUnmapped, systemId, activeColorTable])

  // Publish this scene's world bounds (mapped meshes only, regardless of user visibility) once per load,
  // so the camera pivot can be kept inside the loaded entities. Runs after the mapping traversal above.
  const setEntityBounds = useStore(state => state.setEntityBounds)
  useEffect(() => {
    scene.updateMatrixWorld(true)
    const box = new THREE.Box3()
    const meshBox = new THREE.Box3()
    for (const mesh of allMeshesRef.current) {
      if (mesh.userData.isUnmapped) continue
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
      meshBox.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld)
      box.union(meshBox)
    }
    if (box.isEmpty()) return
    setEntityBounds(url, {
      min: [box.min.x, box.min.y, box.min.z],
      max: [box.max.x, box.max.y, box.max.z]
    })
    return () => setEntityBounds(url, null)
  }, [scene, url, setEntityBounds])

  // Instant O(1) runtime color mode swaps across all loaded meshes without scene rebuilding
  useEffect(() => {
    for (const mesh of allMeshesRef.current) {
      applyPaletteToMesh(mesh, activeColorTable)
    }
  }, [activeColorTable])

  // Runtime matcap swap: load the new texture, then point every matcap material at it.
  // Debounced so scrubbing the matcap slider doesn't download every image on the way.
  useEffect(() => {
    const assign = (tex: THREE.Texture) => {
      const previous = currentMatcapRef.current
      currentMatcapRef.current = tex === matcap ? null : tex
      const mats: THREE.MeshMatcapMaterial[] = [defaultVertexColorMaterial, hoverMaterial, selectMaterial, markedMaterial, ...fallbackMaterialsRef.current.values()]
      for (const mat of mats) mat.matcap = tex
      for (const mesh of boundMeshesSetRef.current) {
        if (mesh.userData.boundMaterial) mesh.userData.boundMaterial.matcap = tex
      }
      if (previous && previous !== tex) previous.dispose() // Never the boot texture: drei caches it
    }

    if (matcapId === bootMatcapId) {
      if (currentMatcapRef.current) assign(matcap)
      return
    }

    let cancelled = false
    const timer = setTimeout(async () => {
      const list = await loadMatcapList()
      const hash = list[String(matcapId)] ?? list['0']
      if (cancelled || !hash) return
      new THREE.TextureLoader().load(`${MATCAP_ROOT}/${hash}.png`, (tex) => {
        if (cancelled) { tex.dispose(); return }
        tex.colorSpace = matcap.colorSpace
        assign(tex)
      })
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [matcapId, bootMatcapId, matcap, defaultVertexColorMaterial, hoverMaterial, selectMaterial, markedMaterial])

  // Helper to determine and assign the material for a mesh based on state priority
  const applyMaterialToMesh = (mesh: THREE.Mesh, isSelected: boolean, isHovered: boolean, isMarked = false) => {
    // Highlight layers feed the contour pass; cut-away and phantom-flagged meshes never outline
    const canHighlight = !mesh.userData.cutHidden && !(highlightUnmapped && mesh.userData.isUnmapped)
    if (canHighlight && isSelected) mesh.layers.enable(HIGHLIGHT_SELECT_LAYER)
    else mesh.layers.disable(HIGHLIGHT_SELECT_LAYER)
    if (canHighlight && isHovered && !isSelected) mesh.layers.enable(HIGHLIGHT_HOVER_LAYER)
    else mesh.layers.disable(HIGHLIGHT_HOVER_LAYER)

    let targetMat: THREE.Material
    if (highlightUnmapped && mesh.userData.isUnmapped) {
      targetMat = unmappedMaterial
    } else if (mesh.userData.cutHidden) {
      targetMat = cutHiddenMaterial
    } else if (isSelected) {
      targetMat = selectMaterial
    } else if (isHovered) {
      targetMat = hoverMaterial
    } else if (mesh.userData.isBound && mesh.userData.boundMaterial) {
      targetMat = mesh.userData.boundMaterial
    } else if (isMarked) {
      targetMat = markedMaterial
    } else {
      targetMat = mesh.userData.defaultMaterial || mesh.material
    }

    if (targetMat && mesh.material !== targetMat) {
      mesh.material = targetMat
    }
  }

  // Resolve an entity id (mesh or folder) to this scene's meshes via the pre-indexed map.
  // With `linked`, entities sharing its group key (left + right copy) resolve too.
  const resolveEntityMeshes = (entityId: string | null, linked = false): Set<THREE.Mesh> => {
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
  }

  // Resolve a structure key (and optional side) to this scene's meshes without linkEntities cross-talk
  const resolveStructureMeshes = (structureKey: string, side?: 'left' | 'right'): Set<THREE.Mesh> => {
    const result = new Set<THREE.Mesh>()
    for (const entityId of getEntityIdsByStructure(structureKey, side)) {
      for (const mesh of resolveEntityMeshes(entityId, false)) {
        result.add(mesh)
      }
    }
    return result
  }

  const [bindingRevision, setBindingRevision] = useState(0)

  // Keep bindings in sync with global binding registry changes
  useEffect(() => {
    return subscribeToBindings(() => {
      setBindingRevision(r => r + 1)
    })
  }, [])

  const unbindMesh = (mesh: THREE.Mesh) => {
    mesh.userData.isBound = false
    if (mesh.material === mesh.userData.boundMaterial) {
      mesh.material = mesh.userData.defaultMaterial || mesh.material
    }
    if (mesh.userData.boundMaterial) {
      mesh.userData.boundMaterial.dispose()
      delete mesh.userData.boundMaterial
      delete mesh.userData.baseColor
    }
  }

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
      const isSelected = prevSelectedMeshesRef.current.has(mesh)
      const isHovered = prevHoveredMeshesRef.current.has(mesh)
      const isMarked = prevMarkedMeshesRef.current.has(mesh)
      applyMaterialToMesh(mesh, isSelected, isHovered, isMarked)
    }

    return () => {
      for (const mesh of newBoundMeshes) {
        unbindMesh(mesh)
      }
    }
  }, [bindingRevision, scene, hiddenIds, chunkMode, selectedNodeId, hoveredNodeId, markedEntityIds, linkEntities, applyMaterialToMesh])

  // Targeted O(1) hover, selection & marked updates via pre-indexed mesh map (zero whole-scene traversals)
  useEffect(() => {
    // 1. Resolve current selected meshes
    const currentSelectedMeshes = resolveEntityMeshes(selectedNodeId, true)

    // 2. Resolve current hovered meshes
    const currentHoveredMeshes = resolveEntityMeshes(hoveredNodeId, true)

    // 3. Resolve current marked meshes (multi-highlight)
    const currentMarkedMeshes = new Set<THREE.Mesh>()
    for (const entityId of markedEntityIds) {
      for (const m of resolveEntityMeshes(entityId)) {
        currentMarkedMeshes.add(m)
      }
    }

    // 4. Compute dirty meshes whose state changed
    const dirtyMeshes = new Set<THREE.Mesh>()
    for (const m of prevHoveredMeshesRef.current) dirtyMeshes.add(m)
    for (const m of prevSelectedMeshesRef.current) dirtyMeshes.add(m)
    for (const m of prevMarkedMeshesRef.current) dirtyMeshes.add(m)
    for (const m of currentHoveredMeshes) dirtyMeshes.add(m)
    for (const m of currentSelectedMeshes) dirtyMeshes.add(m)
    for (const m of currentMarkedMeshes) dirtyMeshes.add(m)

    // 5. Apply targeted material updates only to dirty meshes
    for (const mesh of dirtyMeshes) {
      const isSelected = currentSelectedMeshes.has(mesh)
      const isHovered = currentHoveredMeshes.has(mesh)
      const isMarked = currentMarkedMeshes.has(mesh)
      applyMaterialToMesh(mesh, isSelected, isHovered, isMarked)
    }

    prevHoveredMeshesRef.current = currentHoveredMeshes
    prevSelectedMeshesRef.current = currentSelectedMeshes
    prevMarkedMeshesRef.current = currentMarkedMeshes
  }, [selectedNodeId, hoveredNodeId, markedEntityIds, linkEntities, selectMaterial, hoverMaterial, markedMaterial, unmappedMaterial, highlightUnmapped])

  // Global viewport display toggles: update wireframe on shared materials in O(1) & apply unmapped highlight swaps
  useEffect(() => {
    defaultVertexColorMaterial.wireframe = wireframeMode
    hoverMaterial.wireframe = wireframeMode
    selectMaterial.wireframe = wireframeMode
    markedMaterial.wireframe = wireframeMode
    fallbackMaterialsRef.current.forEach(mat => {
      mat.wireframe = wireframeMode
    })
    for (const mesh of boundMeshesSetRef.current) {
      if (mesh.userData.boundMaterial) {
        mesh.userData.boundMaterial.wireframe = wireframeMode
      }
    }

    for (const mesh of allMeshesRef.current) {
      const isSelected = prevSelectedMeshesRef.current.has(mesh)
      const isHovered = prevHoveredMeshesRef.current.has(mesh)
      const isMarked = prevMarkedMeshesRef.current.has(mesh)
      applyMaterialToMesh(mesh, isSelected, isHovered, isMarked)
    }
  }, [wireframeMode, highlightUnmapped, defaultVertexColorMaterial, selectMaterial, hoverMaterial, markedMaterial, unmappedMaterial])

  // --- View cutaway: per-frame classification ---
  const { gl, camera, controls } = useThree()
  const cutTargetRef = useRef(new THREE.Vector3())
  const cutForwardRef = useRef(new THREE.Vector3())
  // Inputs of the last classification; when none changed, the frame skips all per-mesh work
  const cutLastRef = useRef({
    mode: null as CutMode | null,
    camera: new THREE.Vector3(NaN, NaN, NaN),
    target: new THREE.Vector3(NaN, NaN, NaN),
    focus: null as Set<THREE.Mesh> | null,
    meshes: null as THREE.Mesh[] | null
  })

  useEffect(() => {
    gl.localClippingEnabled = true
  }, [gl])

  // Settings sync: face culling on the solid anatomy materials. Ghosts stay front faces only:
  // they are blended, so inner walls would double the costliest part of the x-ray for little gain.
  useEffect(() => {
    const side = toThreeSide(meshSide)
    const mats: THREE.Material[] = [defaultVertexColorMaterial, hoverMaterial, selectMaterial, markedMaterial, ...fallbackMaterialsRef.current.values()]
    for (const mat of mats) {
      if (mat.side !== side) {
        mat.side = side
        mat.needsUpdate = true
      }
    }
    for (const mesh of boundMeshesSetRef.current) {
      if (mesh.userData.boundMaterial && mesh.userData.boundMaterial.side !== side) {
        mesh.userData.boundMaterial.side = side
        mesh.userData.boundMaterial.needsUpdate = true
      }
    }
  }, [meshSide, defaultVertexColorMaterial, hoverMaterial, selectMaterial, markedMaterial])

  useEffect(() => {
    ghostMaterial.color.set(cutawayGhostColor)
    isolateGhostMaterial.color.set(cutawayGhostColor)
    isolateGhostMaterial.opacity = cutawayGhostOpacity // The plane ghost's opacity fades per frame
  }, [ghostMaterial, isolateGhostMaterial, cutawayGhostColor, cutawayGhostOpacity])

  // Any input of the per-frame pass changed: force a full pass
  useEffect(() => {
    cutLastRef.current.meshes = null
  }, [targetBounds, cutawayGhostOpacity, cutawayGhostFullAt, cutawayGhostGoneAt])

  // Opaque materials that get cut by the plane (the select material never is: focus stays whole)
  const syncCutClipping = (active: boolean) => {
    const apply = (mat: THREE.Material, on: boolean) => {
      if ((mat.clippingPlanes?.length ?? 0) !== (on ? 1 : 0)) {
        mat.clippingPlanes = on ? [cutPlane] : []
      }
    }
    apply(defaultVertexColorMaterial, active)
    apply(hoverMaterial, active)
    apply(markedMaterial, active)
    fallbackMaterialsRef.current.forEach(mat => apply(mat, active))
    for (const mesh of boundMeshesSetRef.current) {
      if (mesh.userData.boundMaterial) apply(mesh.userData.boundMaterial, active)
    }
  }

  // Hover isolate trigger: an Explorer row hover (previewNodeId). This scene's share of the hovered entity
  const previewNodeId = useStore(state => state.previewNodeId)
  const previewMeshesRef = useRef<Set<THREE.Mesh>>(new Set())
  useEffect(() => {
    previewMeshesRef.current = resolveEntityMeshes(previewNodeId, true)
  }, [previewNodeId, linkEntities])
  useEffect(() => () => { previewVisibleBySource.delete(url) }, [url])

  // Isolate focus = hovered + selected; rebuilt only when either set changes, so the frame skip keeps working
  const isolateFocusRef = useRef({
    preview: null as Set<THREE.Mesh> | null,
    selected: null as Set<THREE.Mesh> | null,
    focus: new Set<THREE.Mesh>()
  })
  const getIsolateFocus = (): Set<THREE.Mesh> => {
    const cache = isolateFocusRef.current
    const preview = previewMeshesRef.current
    const selected = prevSelectedMeshesRef.current
    if (cache.preview !== preview || cache.selected !== selected) {
      cache.preview = preview
      cache.selected = selected
      cache.focus = new Set([...preview, ...selected])
    }
    return cache.focus
  }

  // Meshes exempt from the cut in the current mode, and which mode is running
  const cutFocusRef = useRef<Set<THREE.Mesh>>(new Set())
  const cutModeRef = useRef<CutMode | null>(null)

  // 'clipped': sliced by the plane, camera-side part ghosted. 'ghost': whole mesh ghosted (isolate)
  type CutState = 'none' | 'hidden' | 'clipped' | 'ghost'

  const setMeshCut = (mesh: THREE.Mesh, state: CutState) => {
    const prev: CutState = mesh.userData.cutState ?? 'none'
    if (prev === state) return
    mesh.userData.cutState = state

    let ghost: THREE.Mesh | undefined = mesh.userData.cutGhost
    const ghosted = state === 'clipped' || state === 'ghost'
    if (ghosted && !ghost) {
      ghost = new THREE.Mesh(mesh.geometry, ghostMaterial)
      ghost.raycast = () => {} // Ghosts must never intercept raycasting
      ghost.userData.isCutGhost = true
      mesh.add(ghost)
      mesh.userData.cutGhost = ghost
    }
    if (ghost) {
      ghost.material = state === 'ghost' ? isolateGhostMaterial : ghostMaterial
      ghost.visible = ghosted
    }

    // A whole-mesh ghost hides the opaque mesh, like 'hidden' (no highlight, pointer passes through)
    const wasHidden = Boolean(mesh.userData.cutHidden)
    mesh.userData.cutHidden = state === 'hidden' || state === 'ghost'
    if (wasHidden !== mesh.userData.cutHidden) {
      applyMaterialToMesh(mesh, prevSelectedMeshesRef.current.has(mesh), prevHoveredMeshesRef.current.has(mesh), prevMarkedMeshesRef.current.has(mesh))
    }
  }

  const getWorldSphere = (mesh: THREE.Mesh): THREE.Sphere => {
    let sphere: THREE.Sphere | undefined = mesh.userData.worldSphere
    if (!sphere) {
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
      sphere = mesh.geometry.boundingSphere!.clone().applyMatrix4(mesh.matrixWorld)
      mesh.userData.worldSphere = sphere
    }
    return sphere
  }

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
        }
      }
    }
  })

  useFrame(() => {
    // An Explorer hover isolates (with or without a selection) if any model draws part of the hovered
    // entity; otherwise a selection drives the plane.
    let drawsPreview = false
    for (const mesh of previewMeshesRef.current) {
      if (mesh.visible) { drawsPreview = true; break }
    }
    previewVisibleBySource.set(url, drawsPreview)
    let previewShown = false
    if (previewNodeId !== null) {
      for (const shown of previewVisibleBySource.values()) {
        if (shown) { previewShown = true; break }
      }
    }
    const mode: CutMode | null = !cutawayEnabled
      ? null
      : previewShown
        ? 'isolate'
        : selectedNodeId && typeof (controls as any)?.getTarget === 'function'
          ? 'plane'
          : null
    cutModeRef.current = mode
    syncCutClipping(mode === 'plane')

    const last = cutLastRef.current

    if (!mode) {
      if (cutActiveRef.current) {
        cutActiveRef.current = false
        last.meshes = null // Force a full pass on the next activation
        for (const mesh of allMeshesRef.current) setMeshCut(mesh, 'none')
      }
      return
    }
    cutActiveRef.current = true

    if (mode === 'isolate') {
      const focus = getIsolateFocus()
      cutFocusRef.current = focus
      // Skip when mode, camera, focus and the mesh list are unchanged (no pivot: there is no plane)
      if (
        last.mode === mode &&
        last.camera.equals(camera.position) &&
        last.focus === focus &&
        last.meshes === allMeshesRef.current
      ) {
        return
      }
      last.mode = mode
      last.camera.copy(camera.position)
      last.focus = focus
      last.meshes = allMeshesRef.current

      for (const mesh of allMeshesRef.current) {
        if (focus.has(mesh) || !mesh.visible) {
          setMeshCut(mesh, 'none')
        } else if (getWorldSphere(mesh).containsPoint(camera.position)) {
          setMeshCut(mesh, 'hidden') // Camera is inside it
        } else {
          setMeshCut(mesh, 'ghost')
        }
      }
      return
    }

    // Plane cutaway. Pivot: the orbit target
    const target = cutTargetRef.current
    ;(controls as any).getTarget(target)
    const focus = prevSelectedMeshesRef.current
    cutFocusRef.current = focus

    // Skip when mode, camera, pivot, focus and the mesh list (rebuilt on visibility changes) are unchanged
    if (
      last.mode === mode &&
      last.camera.equals(camera.position) &&
      last.target.equals(target) &&
      last.focus === focus &&
      last.meshes === allMeshesRef.current
    ) {
      return
    }
    last.mode = mode
    last.camera.copy(camera.position)
    last.target.copy(target)
    last.focus = focus
    last.meshes = allMeshesRef.current

    // Plane through the pivot, normal pointing away from the camera: the far side is kept
    const forward = cutForwardRef.current.subVectors(target, camera.position)
    if (forward.lengthSq() < 1e-12) camera.getWorldDirection(forward)
    forward.normalize()
    cutPlane.setFromNormalAndCoplanarPoint(forward, target)
    ghostPlane.copy(cutPlane).negate()

    // Ghost fade by zoom: how far the camera is, relative to the distance that frames the selection,
    // so zooming in on a tonsil and on the whole brain feel the same. Far: ghosts give context.
    // Close: what blocks the selection disappears completely. Unknown framing: ghosts stay.
    const cameraDistance = camera.position.distanceTo(target)
    const perspective = camera as THREE.PerspectiveCamera
    let ghostFade = 1
    if (targetBounds && perspective.isPerspectiveCamera) {
      const zoom = cameraDistance / getFitDistance(perspective, targetBounds.radius * FRAME_PADDING)
      ghostFade = cutawayGhostFullAt > cutawayGhostGoneAt
        ? THREE.MathUtils.clamp((zoom - cutawayGhostGoneAt) / (cutawayGhostFullAt - cutawayGhostGoneAt), 0, 1)
        : zoom > cutawayGhostGoneAt ? 1 : 0
    }
    ghostMaterial.opacity = cutawayGhostOpacity * ghostFade
    ghostMaterial.visible = ghostFade > 0 // Fully faded: skip the ghosts' draw calls

    for (const mesh of allMeshesRef.current) {
      if (focus.has(mesh) || !mesh.visible) {
        setMeshCut(mesh, 'none')
        continue
      }
      const sphere = getWorldSphere(mesh)
      if (sphere.containsPoint(camera.position)) {
        setMeshCut(mesh, 'hidden') // Camera is inside it
      } else if (cutPlane.distanceToPoint(sphere.center) >= sphere.radius) {
        setMeshCut(mesh, 'none') // Entirely beyond the plane
      } else {
        setMeshCut(mesh, 'clipped') // Reaches the camera side: sliced, camera-side part ghosted (fading)
      }
    }
  })

  // Cut-away surfaces let pointer events pass through to whatever lies behind them
  const isCutAway = (e: any): boolean => {
    if (!cutActiveRef.current) return false
    const obj = e.object
    if (obj.userData.cutHidden) return true
    if (cutFocusRef.current.has(obj)) return false
    return cutModeRef.current === 'plane' && cutPlane.distanceToPoint(e.point) < 0
  }

  const handleClick = (e: any) => {
    // 1. Ignore clicks on invisible meshes or filtered phantom meshes before stopping propagation
    if (!e.object.visible) return
    if (filterUnmapped && e.object.userData.isUnmapped && !highlightUnmapped) return
    if (isCutAway(e)) return

    e.stopPropagation()

    // 2. Ignore if pointer moved > 5 pixels (drag gesture)
    if (pointerDownPosRef.current) {
      const dx = e.clientX - pointerDownPosRef.current.x
      const dy = e.clientY - pointerDownPosRef.current.y
      if (Math.hypot(dx, dy) > 5) {
        return
      }
    }

    const objectName = e.object.userData.canonicalId || e.object.userData.nodeId || e.object.userData.name || e.object.name
    setSelectedNodeId(objectName)

    const box = new THREE.Box3().setFromObject(e.object)
    const sphere = box.getBoundingSphere(new THREE.Sphere())
    setTargetBounds({
      center: [sphere.center.x, sphere.center.y, sphere.center.z],
      radius: sphere.radius
    })
  }

  const handlePointerOver = (e: any) => {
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

  const handlePointerOut = (e: any) => {
    e.stopPropagation()
    const objectName = e.object.userData.canonicalId || e.object.userData.nodeId || e.object.userData.name || e.object.name
    if (useStore.getState().hoveredNodeId === objectName) {
      setHoveredNodeId(null)
    }
  }

  const handlePointerMissed = (e: any) => {
    // If dragging in empty space, do NOT clear selection!
    if (pointerDownPosRef.current) {
      const dx = e.clientX - pointerDownPosRef.current.x
      const dy = e.clientY - pointerDownPosRef.current.y
      if (Math.hypot(dx, dy) > 5) {
        return
      }
    }
    setTargetBounds(null)
    setSelectedNodeId(null)
  }

  return (
    <Bvh firstHitOnly>
      <primitive 
        object={scene} 
        onClick={handleClick} 
        onPointerOver={handlePointerOver}
        onPointerMove={handlePointerOver}
        onPointerOut={handlePointerOut}
        onPointerMissed={handlePointerMissed} 
      />
    </Bvh>
  )
}

export function EntityRenderer({ visible = true }: { visible?: boolean }) {
  const hiddenNodeIds = useStore(state => state.hiddenNodeIds)
  const visibleSystems = useStore(state => state.visibleSystems)
  const chunkMode = useStore(state => state.chunkMode)
  
  if (!visible) return null;

  // Filter root systems based on the user's Settings toggles
  const activeSystems = hierarchyData.children.filter((sys: any) => isSystemVisible(visibleSystems, sys))

  return (
    <group>
      {activeSystems.map((sys: any) => {
        // Construct the chunked URL based on the pipeline's sanitization:
        // Lowercase, & replaced with 'and', non-alphanumeric replaced with underscores, ending in _core.glb
        const safeName = sys.name.replace(/&/g, 'and').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
        
        // Grab the URLs from our dynamic registry (which handles @threshold suffixes)
        const sysUrls = systemUrls[safeName]
        if (!sysUrls) return null;

        const urlsToLoad: string[] = []
        if (sysUrls.core) {
          urlsToLoad.push(sysUrls.core)
        }
        if (chunkMode === 'anatomical' && sysUrls.detail) {
          urlsToLoad.push(sysUrls.detail)
        }

        if (urlsToLoad.length === 0) return null;

        return (
          <React.Fragment key={sys.id}>
            {urlsToLoad.map((url) => (
              <ModelErrorBoundary key={url}>
                <Suspense fallback={null}>
                  <MonolithicSystem url={url} hiddenIds={hiddenNodeIds} chunkMode={chunkMode} systemId={sys.id} />
                </Suspense>
              </ModelErrorBoundary>
            ))}
          </React.Fragment>
        )
      })}
    </group>
  )
}
