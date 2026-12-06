/* eslint-disable react-hooks/immutability -- Three.js materials and uniforms are mutated imperatively */
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useTexture } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useRenderStore } from '../renderStore'
import {
  applyLook,
  setLookTint,
  HIGHLIGHT_SELECT_COLOR,
  HIGHLIGHT_HOVER_COLOR,
  HIGHLIGHT_MARKED_COLOR
} from './lookMaterial'
import { BUILTIN_MATCAP_ID, BUILTIN_MATCAP_URL, getMatcap } from './matcapLibrary'

const HULL_VERT = /* glsl */ `
#include <clipping_planes_pars_vertex>
uniform float uThickness;
uniform vec2 uResolution;
void main() {
	vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
	#include <clipping_planes_vertex>
	vec4 clipPos = projectionMatrix * mvPosition;
	vec3 viewNormal = normalize( normalMatrix * normal );
	vec2 projN = ( projectionMatrix * vec4( viewNormal, 0.0 ) ).xy;
	float len = length( projN );
	if ( len > 1e-5 && clipPos.w > 0.0 ) {
		clipPos.xy += ( projN / len ) * ( uThickness * 2.0 / uResolution ) * clipPos.w;
	}
	gl_Position = clipPos;
}
`

const HULL_FRAG = /* glsl */ `
#include <clipping_planes_pars_fragment>
uniform vec3 uColor;
void main() {
	#include <clipping_planes_fragment>
	gl_FragColor = vec4( uColor, 1.0 );
}
`

const GLASS_VERT = /* glsl */ `
#include <clipping_planes_pars_vertex>
varying vec3 vGlassN;
varying vec3 vGlassV;
void main() {
	vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
	#include <clipping_planes_vertex>
	vGlassN = normalize( normalMatrix * normal );
	vGlassV = normalize( -mvPosition.xyz );
	gl_Position = projectionMatrix * mvPosition;
}
`

const GLASS_FRAG = /* glsl */ `
#include <clipping_planes_pars_fragment>
varying vec3 vGlassN;
varying vec3 vGlassV;
void main() {
	#include <clipping_planes_fragment>
	vec3 n = normalize( vGlassN );
	vec3 v = normalize( vGlassV );
	float ndotv = clamp( dot( n, v ), 0.0, 1.0 );
	float fresnel = pow( 1.0 - ndotv, 3.2 );
	vec3 h1 = normalize( normalize( vec3( 0.45, 0.58, 0.68 ) ) + v );
	vec3 h2 = normalize( normalize( vec3( -0.55, -0.25, 0.78 ) ) + v );
	float spec1 = pow( max( dot( n, h1 ), 0.0 ), 160.0 );
	float spec2 = pow( max( dot( n, h2 ), 0.0 ), 36.0 );
	vec3 col = vec3( 0.92, 0.97, 1.0 ) * ( fresnel * 0.45 ) + vec3( 1.0 ) * ( spec1 * 0.95 + spec2 * 0.22 );
	float alpha = clamp( 0.04 + fresnel * 0.42 + spec1 * 0.9 + spec2 * 0.16, 0.0, 0.95 );
	gl_FragColor = vec4( col, alpha );
}
`

const GLASS_RIM_FRAG = /* glsl */ `
#include <clipping_planes_pars_fragment>
uniform vec3 uColor;
void main() {
	#include <clipping_planes_fragment>
	vec3 n = normalize( vGlassN );
	vec3 v = normalize( vGlassV );
	float rim = smoothstep( 0.38, 0.76, 1.0 - clamp( dot( n, v ), 0.0, 1.0 ) );
	gl_FragColor = vec4( uColor, rim * 0.9 );
}
`

function makeGlassRimMaterial(color: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: GLASS_VERT,
    fragmentShader: GLASS_RIM_FRAG,
    uniforms: { uColor: { value: new THREE.Color(color) } },
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    clipping: true
  })
}

function makeHullOutlineMaterial(
  color: string,
  thickness: { value: number },
  resolution: { value: THREE.Vector2 }
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: HULL_VERT,
    fragmentShader: HULL_FRAG,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uThickness: thickness,
      uResolution: resolution
    },
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    clipping: true
  })
}

// 'front' culls inner walls (open sheets/tubes show holes, see ZANATOMY_QUIRKS.md 3.2); 'double' renders both
export const toThreeSide = (side: 'front' | 'double'): THREE.Side =>
  side === 'double' ? THREE.DoubleSide : THREE.FrontSide

export interface EntityMaterials {
  matcap: THREE.Texture
  currentMatcapRef: React.MutableRefObject<THREE.Texture | null>
  defaultVertexColorMaterial: THREE.MeshMatcapMaterial
  glassMaterial: THREE.ShaderMaterial
  clearMaterial: THREE.MeshBasicMaterial
  darkGlassMaterial: THREE.MeshPhongMaterial
  glassHoverMaterial: THREE.MeshBasicMaterial
  glassSelectMaterial: THREE.MeshBasicMaterial
  glassOutlineHoverMaterial: THREE.ShaderMaterial
  glassOutlineSelectMaterial: THREE.ShaderMaterial
  fallbackMaterialsRef: React.MutableRefObject<Map<string, THREE.MeshMatcapMaterial>>
  sharedPointsMaterial: THREE.PointsMaterial
  hoverMaterial: THREE.MeshMatcapMaterial
  selectMaterial: THREE.MeshMatcapMaterial
  markedMaterial: THREE.MeshMatcapMaterial
  selectHullMaterial: THREE.ShaderMaterial
  hoverHullMaterial: THREE.ShaderMaterial
  unmappedMaterial: THREE.MeshBasicMaterial
  cutHiddenMaterial: THREE.MeshBasicMaterial
  syncCutClipping: (cutPlane: THREE.Plane, active: boolean) => void
}

/**
 * Creates, syncs, and disposes the shared material set for a loaded model file
 * ("One Material" Rule + highlight, glass, hull outline, and cutaway helper materials).
 */
export function useEntityMaterials(
  boundMeshesSetRef: React.MutableRefObject<Set<THREE.Mesh>>
): EntityMaterials {
  const wireframeMode = useRenderStore(state => state.wireframeMode)
  const meshSide = useRenderStore(state => state.meshSide)
  const highlightFill = useRenderStore(state => state.highlightFill)
  const highlightTint = useRenderStore(state => state.highlightTint)
  const hullOutlineThickness = useRenderStore(state => state.hullOutlineThickness)
  const matcapId = useRenderStore(state => state.matcapId)
  const size = useThree(state => state.size)

  // Built-in matcap ships with the app (all matcaps are local), so models render offline.
  // Other picks are swapped in place once loaded, see below.
  const matcap = useTexture(BUILTIN_MATCAP_URL)
  const currentMatcapRef = useRef<THREE.Texture | null>(null)

  // Shared default material for all vertex-colored anatomy meshes ("One Material" Rule)
  const defaultVertexColorMaterial = useMemo(() => {
    const mat = new THREE.MeshMatcapMaterial({
      matcap,
      color: new THREE.Color(1, 1, 1),
      vertexColors: true,
      side: THREE.FrontSide // Synced from the meshSide setting below
    })
    applyLook(mat, 'context')
    return mat
  }, [matcap])

  // Shared optional surface materials (declared by entity sources via entityRegistry.entitySurfaces)
  const glassMaterial = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: GLASS_VERT,
    fragmentShader: GLASS_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    clipping: true
  }), [])

  const clearMaterial = useMemo(() => new THREE.MeshBasicMaterial({
    color: new THREE.Color(0xe6f4ff),
    transparent: true,
    opacity: 0.03,
    depthWrite: false,
    side: THREE.FrontSide
  }), [])

  const darkGlassMaterial = useMemo(() => new THREE.MeshPhongMaterial({
    color: new THREE.Color(0x050608),
    specular: new THREE.Color(0x3a424c),
    shininess: 90,
    side: THREE.DoubleSide
  }), [])

  // Translucent highlight variants so 'glass' / 'clear' surfaces stay see-through when hovered or selected
  const glassHoverMaterial = useMemo(() => new THREE.MeshBasicMaterial({
    color: new THREE.Color(HIGHLIGHT_HOVER_COLOR),
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.FrontSide
  }), [])

  const glassSelectMaterial = useMemo(() => new THREE.MeshBasicMaterial({
    color: new THREE.Color(HIGHLIGHT_SELECT_COLOR),
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
    side: THREE.FrontSide
  }), [])

  // Edge-only Fresnel rim outlines for translucent meshes (since a solid BackSide hull would show straight through glass)
  const glassOutlineHoverMaterial = useMemo(() => makeGlassRimMaterial(HIGHLIGHT_HOVER_COLOR), [])
  const glassOutlineSelectMaterial = useMemo(() => makeGlassRimMaterial(HIGHLIGHT_SELECT_COLOR), [])

  useEffect(() => () => {
    glassMaterial.dispose()
    clearMaterial.dispose()
    darkGlassMaterial.dispose()
    glassHoverMaterial.dispose()
    glassSelectMaterial.dispose()
    glassOutlineHoverMaterial.dispose()
    glassOutlineSelectMaterial.dispose()
  }, [glassMaterial, clearMaterial, darkGlassMaterial, glassHoverMaterial, glassSelectMaterial, glassOutlineHoverMaterial, glassOutlineSelectMaterial])

  // Cache for any non-vertex-color fallback materials keyed by hex color
  const fallbackMaterialsRef = useRef<Map<string, THREE.MeshMatcapMaterial>>(new Map())

  // Shared PointsMaterial for vertex inspection mode
  const sharedPointsMaterial = useMemo(() => new THREE.PointsMaterial({
    size: 4,
    sizeAttenuation: false,
    color: 0x00ffff
  }), [])

  // Dedicated highlight materials. They keep vertex colors so the fill can be solid (tint mix 1,
  // the classic neon look), a tint over the entity's own color, or none (outside outline only).
  const hoverMaterial = useMemo(() => {
    const mat = new THREE.MeshMatcapMaterial({
      matcap,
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
      matcap,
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
      matcap,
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

  // Inverted-hull outside outline materials (screen-space extruded BackSide shells, zero post-processing)
  const hullUniforms = useMemo(() => ({
    thickness: { value: useRenderStore.getState().hullOutlineThickness },
    resolution: { value: new THREE.Vector2(1, 1) }
  }), [])
  const selectHullMaterial = useMemo(
    () => makeHullOutlineMaterial(HIGHLIGHT_SELECT_COLOR, hullUniforms.thickness, hullUniforms.resolution),
    [hullUniforms]
  )
  const hoverHullMaterial = useMemo(
    () => makeHullOutlineMaterial(HIGHLIGHT_HOVER_COLOR, hullUniforms.thickness, hullUniforms.resolution),
    [hullUniforms]
  )
  useEffect(() => () => {
    selectHullMaterial.dispose()
    hoverHullMaterial.dispose()
  }, [selectHullMaterial, hoverHullMaterial])

  useEffect(() => {
    hullUniforms.resolution.value.set(Math.max(1, size.width), Math.max(1, size.height))
  }, [hullUniforms, size.width, size.height])

  useEffect(() => {
    hullUniforms.thickness.value = hullOutlineThickness
  }, [hullUniforms, hullOutlineThickness])

  // Neon yellow wireframe material to visually flag phantom / unmapped meshes
  const unmappedMaterial = useMemo(() => new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FFEA00'), // Alert Yellow
    wireframe: true,
    side: THREE.DoubleSide
  }), [])

  // Material.visible = false skips rendering without touching mesh.visible (which mirrors hiddenNodeIds)
  const cutHiddenMaterial = useMemo(() => new THREE.MeshBasicMaterial({ visible: false }), [])

  // Runtime matcap swap: load the new texture, then point every matcap material at it.
  // Debounced so stepping through the dropdown doesn't load every image on the way.
  useEffect(() => {
    const assign = (tex: THREE.Texture) => {
      const previous = currentMatcapRef.current
      currentMatcapRef.current = tex === matcap ? null : tex
      const mats: THREE.MeshMatcapMaterial[] = [
        defaultVertexColorMaterial,
        hoverMaterial,
        selectMaterial,
        markedMaterial,
        ...fallbackMaterialsRef.current.values()
      ]
      for (const mat of mats) mat.matcap = tex
      for (const mesh of boundMeshesSetRef.current) {
        if (mesh.userData.boundMaterial) mesh.userData.boundMaterial.matcap = tex
      }
      if (previous && previous !== tex) previous.dispose() // Never the boot texture: drei caches it
    }

    if (matcapId === BUILTIN_MATCAP_ID) {
      if (currentMatcapRef.current) assign(matcap)
      return
    }

    let cancelled = false
    const timer = setTimeout(() => {
      new THREE.TextureLoader().load(getMatcap(matcapId).url, (tex) => {
        if (cancelled) { tex.dispose(); return }
        tex.colorSpace = matcap.colorSpace
        assign(tex)
      })
    }, 80)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [matcapId, matcap, defaultVertexColorMaterial, hoverMaterial, selectMaterial, markedMaterial, boundMeshesSetRef])

  // Global wireframe toggle: update shared materials in O(1)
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
  }, [wireframeMode, defaultVertexColorMaterial, selectMaterial, hoverMaterial, markedMaterial, boundMeshesSetRef])

  // Settings sync: face culling on the solid anatomy materials. Ghosts stay front faces only:
  // they are blended, so inner walls would double the costliest part of the x-ray for little gain.
  useEffect(() => {
    const side = toThreeSide(meshSide)
    const mats: THREE.Material[] = [
      defaultVertexColorMaterial,
      hoverMaterial,
      selectMaterial,
      markedMaterial,
      ...fallbackMaterialsRef.current.values()
    ]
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
  }, [meshSide, defaultVertexColorMaterial, hoverMaterial, selectMaterial, markedMaterial, boundMeshesSetRef])

  // Opaque materials that get cut by the plane (the select material never is: focus stays whole)
  const syncCutClipping = useCallback((cutPlane: THREE.Plane, active: boolean) => {
    const apply = (mat: THREE.Material, on: boolean) => {
      if ((mat.clippingPlanes?.length ?? 0) !== (on ? 1 : 0)) {
        mat.clippingPlanes = on ? [cutPlane] : []
      }
    }
    apply(defaultVertexColorMaterial, active)
    apply(glassMaterial, active)
    apply(glassHoverMaterial, active)
    apply(glassSelectMaterial, active)
    apply(glassOutlineHoverMaterial, active)
    apply(glassOutlineSelectMaterial, active)
    apply(clearMaterial, active)
    apply(darkGlassMaterial, active)
    apply(hoverMaterial, active)
    apply(hoverHullMaterial, active)
    apply(markedMaterial, active)
    fallbackMaterialsRef.current.forEach(mat => apply(mat, active))
    for (const mesh of boundMeshesSetRef.current) {
      if (mesh.userData.boundMaterial) apply(mesh.userData.boundMaterial, active)
    }
  }, [
    defaultVertexColorMaterial,
    glassMaterial,
    glassHoverMaterial,
    glassSelectMaterial,
    glassOutlineHoverMaterial,
    glassOutlineSelectMaterial,
    clearMaterial,
    darkGlassMaterial,
    hoverMaterial,
    hoverHullMaterial,
    markedMaterial,
    boundMeshesSetRef
  ])

  return {
    matcap,
    currentMatcapRef,
    defaultVertexColorMaterial,
    glassMaterial,
    clearMaterial,
    darkGlassMaterial,
    glassHoverMaterial,
    glassSelectMaterial,
    glassOutlineHoverMaterial,
    glassOutlineSelectMaterial,
    fallbackMaterialsRef,
    sharedPointsMaterial,
    hoverMaterial,
    selectMaterial,
    markedMaterial,
    selectHullMaterial,
    hoverHullMaterial,
    unmappedMaterial,
    cutHiddenMaterial,
    syncCutClipping
  }
}
