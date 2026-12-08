/* eslint-disable react-hooks/immutability -- Three.js materials and WebGLRenderer flags are mutated imperatively */
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { useStore, hierarchyData, findNodeAndPath } from '@core/store'
import { useRenderStore } from '../renderStore'
import { FRAME_PADDING } from '../CameraController'
import { cutFrameBounds, isCutPlaneOn, resolveCutAnchor } from '../cutawayAnchor'
import { meshBvhHitsSightCone, setSightCone, sphereHitsSightCone, type SightCone } from './sightCone'

/** Which cutaway mechanism is running (see docs/VIEWPORT_VISIBILITY.md) */
type CutMode = 'isolate' | 'plane'

// 'clipped': sliced by the plane with no ghost. 'clipped-ghost': sliced + camera-side ghost. 'ghost': whole mesh ghosted.
type CutState = 'none' | 'hidden' | 'clipped' | 'clipped-ghost' | 'ghost'

/**
 * Per loaded model (keyed by GLB url): does it currently draw any mesh of the Explorer-hovered entity?
 * Hover isolate runs only if at least one model does, so hovering something hidden, toggled off or
 * not loaded leaves the view alone. Each model writes its own entry every frame (one frame of lag at most).
 */
const previewVisibleBySource = new Map<string, boolean>()

// Distance at which CameraControls.fitToSphere frames a sphere (mirrors camera-controls' getDistanceToFitSphere)
const getFitDistance = (camera: THREE.PerspectiveCamera, radius: number): number => {
  const vFov = THREE.MathUtils.degToRad(camera.getEffectiveFOV())
  const hFov = Math.atan(Math.tan(vFov * 0.5) * camera.aspect) * 2
  const fov = camera.aspect > 1 ? vFov : hFov
  return radius / Math.sin(fov * 0.5)
}

function getWorldSphere(mesh: THREE.Mesh): THREE.Sphere {
  let sphere: THREE.Sphere | undefined = mesh.userData.worldSphere
  if (!sphere) {
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
    sphere = mesh.geometry.boundingSphere!.clone().applyMatrix4(mesh.matrixWorld)
    mesh.userData.worldSphere = sphere
  }
  return sphere
}

interface UseCutawayArgs {
  url: string
  allMeshesRef: React.MutableRefObject<THREE.Mesh[]>
  prevSelectedMeshesRef: React.MutableRefObject<Set<THREE.Mesh>>
  resolveEntityMeshes: (entityId: string | null, linked?: boolean) => Set<THREE.Mesh>
  refreshMeshMaterial: (mesh: THREE.Mesh) => void
  syncCutClipping: (cutPlane: THREE.Plane, active: boolean) => void
}

/**
 * View cutaway: two separate mechanisms (rules: docs/VIEWPORT_VISIBILITY.md).
 * - Hover isolate (Explorer row hover): the hovered entity and the selection stay solid,
 *   every other mesh ghosts whole. No plane.
 * - Plane cutaway (selection, no Explorer hover): a plane through the anchor facing the camera.
 *   Opaque materials keep only what lies beyond the plane; a ghost child renders the camera-side
 *   part translucent. Focus meshes are exempt.
 * In both, meshes whose bounding sphere contains the camera are hidden.
 */
export function useCutaway({
  url,
  allMeshesRef,
  prevSelectedMeshesRef,
  resolveEntityMeshes,
  refreshMeshMaterial,
  syncCutClipping
}: UseCutawayArgs) {
  const selectedNodeId = useStore(state => state.selectedNodeId)
  const targetBounds = useStore(state => state.targetBounds)
  const linkEntities = useStore(state => state.linkEntities)
  const previewNodeId = useStore(state => state.previewNodeId)
  const previewGroupIds = useStore(state => state.previewGroupIds)

  const cutawayEnabled = useRenderStore(state => state.cutawayEnabled)
  const cutawayMode = useRenderStore(state => state.cutawayMode)
  const cutawaySightExact = useRenderStore(state => state.cutawaySightExact)
  const cutawayAnchor = useRenderStore(state => state.cutawayAnchor)
  const cutawayAlwaysOn = useRenderStore(state => state.cutawayAlwaysOn)
  const cutawayGhostEnabled = useRenderStore(state => state.cutawayGhostEnabled)
  const cutawayGhostOpacity = useRenderStore(state => state.cutawayGhostOpacity)
  const cutawayGhostColor = useRenderStore(state => state.cutawayGhostColor)
  const cutawayGhostFullAt = useRenderStore(state => state.cutawayGhostFullAt)
  const cutawayGhostGoneAt = useRenderStore(state => state.cutawayGhostGoneAt)

  const { gl, camera, controls } = useThree()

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

  useEffect(() => () => {
    ghostMaterial.dispose()
    isolateGhostMaterial.dispose()
  }, [ghostMaterial, isolateGhostMaterial])

  const cutActiveRef = useRef(false)
  const cutTargetRef = useRef(new THREE.Vector3())
  const cutForwardRef = useRef(new THREE.Vector3())
  const cutPivotRef = useRef(new THREE.Vector3())
  const sightConeRef = useRef<SightCone>({
    origin: new THREE.Vector3(),
    dir: new THREE.Vector3(),
    length: 0,
    endRadius: 0,
    tanTheta: 0,
    invCosTheta: 1,
    secSq: 1
  })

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

  useEffect(() => {
    ghostMaterial.color.set(cutawayGhostColor)
    isolateGhostMaterial.color.set(cutawayGhostColor)
    const showGhosts = cutawayGhostEnabled && cutawayGhostOpacity > 0
    isolateGhostMaterial.opacity = cutawayGhostOpacity // Selection modes modulate this per frame with zoom fade
    isolateGhostMaterial.visible = showGhosts
    if (!showGhosts) ghostMaterial.visible = false
  }, [ghostMaterial, isolateGhostMaterial, cutawayGhostColor, cutawayGhostEnabled, cutawayGhostOpacity])

  // Any input of the per-frame pass changed: force a full pass
  useEffect(() => {
    cutLastRef.current.meshes = null
  }, [targetBounds, cutawayMode, cutawaySightExact, cutawayGhostEnabled, cutawayGhostOpacity, cutawayGhostFullAt, cutawayGhostGoneAt])

  // Hover isolate trigger: an Explorer row hover (previewNodeId). This scene's share of the hovered entity
  const previewMeshesRef = useRef<Set<THREE.Mesh>>(new Set())
  useEffect(() => {
    const meshes = resolveEntityMeshes(previewNodeId, true)
    for (const entityId of previewGroupIds) {
      for (const m of resolveEntityMeshes(entityId, true)) meshes.add(m)
    }
    previewMeshesRef.current = meshes
  }, [previewNodeId, previewGroupIds, linkEntities, resolveEntityMeshes])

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

  const setMeshCut = (mesh: THREE.Mesh, state: CutState) => {
    const prev: CutState = mesh.userData.cutState ?? 'none'
    if (prev === state) return
    mesh.userData.cutState = state

    let ghost: THREE.Mesh | undefined = mesh.userData.cutGhost
    const ghosted = state === 'clipped-ghost' || state === 'ghost'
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

    // A whole-mesh ghost or hidden mesh hides the opaque mesh (no highlight, pointer passes through)
    const wasHidden = Boolean(mesh.userData.cutHidden)
    mesh.userData.cutHidden = state === 'hidden' || state === 'ghost'
    if (wasHidden !== mesh.userData.cutHidden) {
      refreshMeshMaterial(mesh)
    }
  }

  // Fallback anchor if a selection didn't publish targetBounds
  const selectedNodeCenter = useMemo(() => {
    if (!selectedNodeId) return null
    const match = findNodeAndPath(hierarchyData, selectedNodeId)
    return (match?.node?.center as [number, number, number] | undefined) ?? null
  }, [selectedNodeId])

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
    const ctrl = controls as unknown as { getTarget?: (out: THREE.Vector3) => THREE.Vector3 } | null
    const hasPivot = typeof ctrl?.getTarget === 'function'
    const hasAnchor = Boolean(hasPivot || (selectedNodeId && (targetBounds || selectedNodeCenter)))
    const mode: CutMode | null = !cutawayEnabled
      ? null
      : previewShown
        ? 'isolate'
        : isCutPlaneOn(cutawayEnabled, cutawayAlwaysOn, selectedNodeId) && hasAnchor
          ? 'plane'
          : null
    cutModeRef.current = mode
    syncCutClipping(cutPlane, mode === 'plane' && cutawayMode === 'slice')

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
    const showGhosts = cutawayGhostEnabled && cutawayGhostOpacity > 0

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

      isolateGhostMaterial.opacity = cutawayGhostOpacity
      isolateGhostMaterial.visible = showGhosts
      const blockedState: CutState = showGhosts ? 'ghost' : 'hidden'

      for (const mesh of allMeshesRef.current) {
        if (focus.has(mesh) || !mesh.visible) {
          setMeshCut(mesh, 'none')
        } else if (getWorldSphere(mesh).containsPoint(camera.position)) {
          setMeshCut(mesh, 'hidden') // Camera is inside it
        } else {
          setMeshCut(mesh, blockedState)
        }
      }
      return
    }

    // Plane cutaway. Anchor: the selection or the orbit pivot (cutawayAnchor.ts)
    const target = cutTargetRef.current
    const pivot = cutPivotRef.current
    if (hasPivot) ctrl!.getTarget!(pivot)
    resolveCutAnchor(target, cutawayAnchor, selectedNodeId, targetBounds, selectedNodeCenter, pivot)
    const frameBounds = cutFrameBounds(selectedNodeId, targetBounds)
    const focus = prevSelectedMeshesRef.current
    cutFocusRef.current = focus

    // Skip when mode, camera, anchor, focus and the mesh list (rebuilt on visibility changes) are unchanged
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

    // Plane through the selected object's center, normal pointing away from the camera: the far side is kept
    const forward = cutForwardRef.current.subVectors(target, camera.position)
    const cameraDistance = forward.length()
    if (cameraDistance < 1e-6) camera.getWorldDirection(forward)
    else forward.divideScalar(cameraDistance)
    cutPlane.setFromNormalAndCoplanarPoint(forward, target)
    ghostPlane.copy(cutPlane).negate()

    // Ghost fade by zoom: how far the camera is, relative to the distance that frames the selection,
    // so zooming in on a tonsil and on the whole brain feel the same. Far: ghosts give context.
    // Close: what blocks the selection disappears completely. Unknown framing: ghosts stay.
    let ghostFade = 0
    if (showGhosts) {
      ghostFade = 1
      const perspective = camera as THREE.PerspectiveCamera
      if (frameBounds && perspective.isPerspectiveCamera) {
        const zoom = cameraDistance / getFitDistance(perspective, frameBounds.radius * FRAME_PADDING)
        ghostFade = cutawayGhostFullAt > cutawayGhostGoneAt
          ? THREE.MathUtils.clamp((zoom - cutawayGhostGoneAt) / (cutawayGhostFullAt - cutawayGhostGoneAt), 0, 1)
          : zoom > cutawayGhostGoneAt ? 1 : 0
      }
    }
    const showSelectionGhosts = showGhosts && ghostFade > 0

    if (cutawayMode === 'slice') {
      ghostMaterial.opacity = cutawayGhostOpacity * ghostFade
      ghostMaterial.visible = showSelectionGhosts // Skip ghost draw calls when off or fully faded
      const clippedState: CutState = showSelectionGhosts ? 'clipped-ghost' : 'clipped'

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
          setMeshCut(mesh, clippedState) // Reaches the camera side: sliced (+ optional fading ghost)
        }
      }
      return
    }

    // Whole-mesh cutaway ('hide-front' or 'hide-sight'): zero clipping planes; hides (or whole-ghosts) blocking meshes
    isolateGhostMaterial.opacity = cutawayGhostOpacity * ghostFade
    isolateGhostMaterial.visible = showSelectionGhosts
    const blockedState: CutState = showSelectionGhosts ? 'ghost' : 'hidden'

    if (cutawayMode === 'hide-front') {
      for (const mesh of allMeshesRef.current) {
        if (focus.has(mesh) || !mesh.visible) {
          setMeshCut(mesh, 'none')
          continue
        }
        const sphere = getWorldSphere(mesh)
        if (sphere.containsPoint(camera.position)) {
          setMeshCut(mesh, 'hidden')
        } else if (cutPlane.distanceToPoint(sphere.center) < 0) {
          setMeshCut(mesh, blockedState) // Mesh center sits on the camera side of the selection plane
        } else {
          setMeshCut(mesh, 'none')
        }
      }
      return
    }

    // 'hide-sight': clear meshes intersecting the viewing cone to the selection.
    // Fast broad-phase uses each mesh's bounding sphere; exact mode confirms against its BVH triangles.
    const selRadius = Math.max(frameBounds?.radius ?? 0.03, 0.015) * 1.15
    const sightCone = setSightCone(sightConeRef.current, camera.position, forward, cameraDistance, selRadius)
    for (const mesh of allMeshesRef.current) {
      if (focus.has(mesh) || !mesh.visible) {
        setMeshCut(mesh, 'none')
        continue
      }
      const sphere = getWorldSphere(mesh)
      if (sphere.containsPoint(camera.position)) {
        setMeshCut(mesh, 'hidden')
        continue
      }
      if (!sphereHitsSightCone(sphere.center, sphere.radius, sightCone)) {
        setMeshCut(mesh, 'none')
        continue
      }
      const blocked = cutawaySightExact ? meshBvhHitsSightCone(mesh, sightCone, target) : true
      setMeshCut(mesh, blocked ? blockedState : 'none')
    }
  })

  // Cut-away surfaces let pointer events pass through to whatever lies behind them
  const isCutAway = useCallback((e: ThreeEvent<MouseEvent | PointerEvent>): boolean => {
    if (!cutActiveRef.current) return false
    const obj = e.object as THREE.Mesh
    if (obj.userData.cutHidden) return true
    if (cutFocusRef.current.has(obj)) return false
    return cutModeRef.current === 'plane' && useRenderStore.getState().cutawayMode === 'slice' && cutPlane.distanceToPoint(e.point) < 0
  }, [cutPlane])

  return { isCutAway }
}
