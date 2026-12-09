import { useCallback, useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useStore } from '@core/store'
import { useRenderStore } from '../renderStore'
import type { EntityMaterials } from '../look/entityMaterials'

/**
 * Per-mesh outline for a simulation-bound mesh: same shader as the shared hover/select outline, but its own colour
 * and thickness so the binding can drive them every frame (useSimBindings). Created once, recoloured on state change.
 */
function boundHullFor(mesh: THREE.Mesh, base: THREE.ShaderMaterial, kind: 'hover' | 'select'): THREE.ShaderMaterial {
  let hull = mesh.userData.boundHull as THREE.ShaderMaterial | undefined
  if (!hull) {
    hull = new THREE.ShaderMaterial({
      vertexShader: base.vertexShader,
      fragmentShader: base.fragmentShader,
      uniforms: {
        uColor: { value: new THREE.Color() },
        uThickness: { value: base.uniforms.uThickness.value },
        // Shared with the base outline so it follows viewport resizes
        uResolution: base.uniforms.uResolution
      },
      side: base.side,
      depthWrite: base.depthWrite,
      depthTest: base.depthTest,
      clipping: base.clipping
    })
    mesh.userData.boundHull = hull
  }
  if (mesh.userData.boundHullKind !== kind) {
    hull.uniforms.uColor.value.copy(base.uniforms.uColor.value)
    mesh.userData.boundHullKind = kind
  }
  // The frame loop scales these from the base outline's current colour and thickness
  mesh.userData.boundHullBase = base
  return hull
}

interface UseEntityHighlightArgs {
  materials: EntityMaterials
  allMeshesRef: React.MutableRefObject<THREE.Mesh[]>
  resolveEntityMeshes: (entityId: string | null, linked?: boolean) => Set<THREE.Mesh>
}

/**
 * Manages the material priority ladder (unmapped -> cutHidden -> bound -> selected -> hovered -> marked -> default),
 * where bound meshes show hover/selection as a binding-driven outline,
 * inverted-hull outlines, and targeted O(1) hover / selection / marked updates.
 */
export function useEntityHighlight({
  materials,
  allMeshesRef,
  resolveEntityMeshes
}: UseEntityHighlightArgs) {
  const selectedNodeId = useStore(state => state.selectedNodeId)
  const selectedGroupIds = useStore(state => state.selectedGroupIds)
  const hoveredNodeId = useStore(state => state.hoveredNodeId)
  const hoveredGroupIds = useStore(state => state.hoveredGroupIds)
  const markedEntityIds = useStore(state => state.markedEntityIds)
  const linkEntities = useStore(state => state.linkEntities)

  const highlightUnmapped = useRenderStore(state => state.highlightUnmapped)
  const highlightFill = useRenderStore(state => state.highlightFill)
  const hullOutlineEnabled = useRenderStore(state => state.hullOutlineEnabled)
  const hullOutlineOnHover = useRenderStore(state => state.hullOutlineOnHover)

  const prevHoveredMeshesRef = useRef<Set<THREE.Mesh>>(new Set())
  const prevSelectedMeshesRef = useRef<Set<THREE.Mesh>>(new Set())
  const prevMarkedMeshesRef = useRef<Set<THREE.Mesh>>(new Set())

  const {
    glassMaterial,
    glassHoverMaterial,
    glassSelectMaterial,
    glassOutlineHoverMaterial,
    glassOutlineSelectMaterial,
    hoverMaterial,
    selectMaterial,
    markedMaterial,
    selectHullMaterial,
    hoverHullMaterial,
    unmappedMaterial,
    cutHiddenMaterial
  } = materials

  // Determine and assign the material + optional hull outline for a mesh based on state priority
  const applyMaterialToMesh = useCallback((mesh: THREE.Mesh, isSelected: boolean, isHovered: boolean, isMarked = false) => {
    // Cut-away and phantom-flagged meshes never outline
    const canHighlight = !mesh.userData.cutHidden && !(highlightUnmapped && mesh.userData.isUnmapped)

    const isTranslucentSurface = mesh.userData.surfaceKind === 'glass' || mesh.userData.surfaceKind === 'clear'

    // Simulation-bound meshes keep their bound material (the binding drives it); hover and selection show as an
    // outline instead, whose colour strength and thickness the binding also drives (see useSimBindings)
    const isBound = Boolean(mesh.userData.isBound && mesh.userData.boundMaterial)

    // Inverted-hull outside outline (BackSide extruded shell behind opaque meshes; skip on translucent glass/clear)
    // Hover outline wins over selection outline so hovering a mesh inside a selected group still shows the red outline
    const hullMat = isBound
      ? (!canHighlight || isTranslucentSurface
          ? null
          : isHovered
            ? boundHullFor(mesh, hoverHullMaterial, 'hover')
            : (isSelected ? boundHullFor(mesh, selectHullMaterial, 'select') : null))
      : !hullOutlineEnabled || !canHighlight || isTranslucentSurface
        ? null
        : (isHovered && hullOutlineOnHover)
          ? hoverHullMaterial
          : (isSelected ? selectHullMaterial : null)
    let hull: THREE.Mesh | undefined = mesh.userData.hullOutline
    if (hullMat && !hull) {
      hull = new THREE.Mesh(mesh.geometry, hullMat)
      hull.raycast = () => {}
      hull.userData.isHullOutline = true
      mesh.add(hull)
      mesh.userData.hullOutline = hull
    }
    if (hull) {
      if (hullMat) hull.material = hullMat
      hull.visible = Boolean(hullMat)
    }

    let targetMat: THREE.Material
    if (highlightUnmapped && mesh.userData.isUnmapped) {
      targetMat = unmappedMaterial
    } else if (mesh.userData.cutHidden) {
      targetMat = cutHiddenMaterial
    } else if (isBound) {
      targetMat = mesh.userData.boundMaterial
    } else if (isSelected) {
      targetMat = isTranslucentSurface
        ? (highlightFill === 'none'
            ? (hullOutlineEnabled
                ? (isHovered && hullOutlineOnHover ? glassOutlineHoverMaterial : glassOutlineSelectMaterial)
                : (mesh.userData.defaultMaterial || glassMaterial))
            : glassSelectMaterial)
        : selectMaterial
    } else if (isHovered) {
      targetMat = isTranslucentSurface
        ? (highlightFill === 'none'
            ? (hullOutlineEnabled && hullOutlineOnHover ? glassOutlineHoverMaterial : (mesh.userData.defaultMaterial || glassMaterial))
            : glassHoverMaterial)
        : hoverMaterial
    } else if (isMarked) {
      targetMat = markedMaterial
    } else {
      targetMat = mesh.userData.defaultMaterial || mesh.material
    }

    if (targetMat && mesh.material !== targetMat) {
      mesh.material = targetMat
    }
  }, [
    highlightUnmapped,
    highlightFill,
    hullOutlineEnabled,
    hullOutlineOnHover,
    selectHullMaterial,
    hoverHullMaterial,
    unmappedMaterial,
    cutHiddenMaterial,
    glassOutlineSelectMaterial,
    glassOutlineHoverMaterial,
    glassMaterial,
    glassSelectMaterial,
    glassHoverMaterial,
    selectMaterial,
    hoverMaterial,
    markedMaterial
  ])

  const refreshMeshMaterial = useCallback((mesh: THREE.Mesh) => {
    applyMaterialToMesh(
      mesh,
      prevSelectedMeshesRef.current.has(mesh),
      prevHoveredMeshesRef.current.has(mesh),
      prevMarkedMeshesRef.current.has(mesh)
    )
  }, [applyMaterialToMesh])

  // Targeted O(1) hover, selection & marked updates via pre-indexed mesh map (zero whole-scene traversals)
  useEffect(() => {
    // 1. Resolve current selected meshes
    const currentSelectedMeshes = resolveEntityMeshes(selectedNodeId, true)
    for (const entityId of selectedGroupIds) {
      for (const m of resolveEntityMeshes(entityId, true)) currentSelectedMeshes.add(m)
    }

    // 2. Resolve current hovered meshes
    const currentHoveredMeshes = resolveEntityMeshes(hoveredNodeId, true)
    for (const entityId of hoveredGroupIds) {
      for (const m of resolveEntityMeshes(entityId, true)) currentHoveredMeshes.add(m)
    }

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
  }, [selectedNodeId, selectedGroupIds, hoveredNodeId, hoveredGroupIds, markedEntityIds, linkEntities, resolveEntityMeshes, applyMaterialToMesh])

  // Re-apply materials across all meshes when unmapped-highlight mode toggles
  useEffect(() => {
    for (const mesh of allMeshesRef.current) {
      refreshMeshMaterial(mesh)
    }
    // Only re-walk every mesh when unmapped highlight changes (other changes are handled by the targeted effect above)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightUnmapped, unmappedMaterial])

  return {
    prevSelectedMeshesRef,
    refreshMeshMaterial
  }
}
