import { useEffect, useMemo, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { EffectComposer, N8AO, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { useShallow } from 'zustand/react/shallow'
import * as THREE from 'three'
import { useStore, useThemeStore } from '@core/store'
import { useRenderStore } from '../renderStore'
import { HIGHLIGHT_HOVER_COLOR, HIGHLIGHT_SELECT_COLOR, lookUniforms } from './lookMaterial'
import { ContourEffect } from './ContourEffect'

/**
 * Drives the look effects. Mounted once inside <Canvas>.
 *
 *  - Material effects (rim, focus+context, depth fade): only uniform writes, every frame at most
 *    two numbers. No passes.
 *  - Post effects (contours, AO): an EffectComposer is mounted ONLY while at least one of them is on.
 *    With both off, the canvas renders exactly as before, with zero overhead.
 */

// The composer turns the renderer's own tone mapping off; re-apply the same curve as an effect
const TONE_MAPPING_MODES: Partial<Record<THREE.ToneMapping, ToneMappingMode>> = {
  [THREE.LinearToneMapping]: ToneMappingMode.LINEAR,
  [THREE.ReinhardToneMapping]: ToneMappingMode.REINHARD,
  [THREE.CineonToneMapping]: ToneMappingMode.CINEON,
  [THREE.ACESFilmicToneMapping]: ToneMappingMode.ACES_FILMIC,
  [THREE.AgXToneMapping]: ToneMappingMode.AGX,
  [THREE.NeutralToneMapping]: ToneMappingMode.NEUTRAL
}

const HIDDEN_ALPHA = { hide: 0, xray: 0.3, show: 1 } as const

/** First opaque background color behind the canvas element (the canvas itself is transparent) */
function readBackground(el: HTMLElement | null): string | null {
  for (let node = el; node; node = node.parentElement) {
    const bg = getComputedStyle(node).backgroundColor
    const m = bg.match(/rgba?\(([^)]+)\)/)
    if (!m) continue
    const parts = m[1].split(',').map(s => parseFloat(s))
    if (parts.length === 4 && parts[3] === 0) continue
    return `rgb(${parts[0]}, ${parts[1]}, ${parts[2]})`
  }
  return null
}

export function RenderPipeline() {
  const { gl, camera, controls } = useThree()
  const look = useRenderStore(useShallow(s => ({
    matcapAngle: s.matcapAngle,
    lookBrightness: s.lookBrightness,
    lookShadowLift: s.lookShadowLift,
    rimStrength: s.rimStrength,
    rimPower: s.rimPower,
    rimMode: s.rimMode,
    contextDesaturate: s.contextDesaturate,
    contextFade: s.contextFade,
    depthFade: s.depthFade,
    depthFadeStart: s.depthFadeStart,
    depthFadeLength: s.depthFadeLength,
    contoursEnabled: s.contoursEnabled,
    aoEnabled: s.aoEnabled
  })))
  const hasSelection = useStore(s => s.selectedNodeId !== null || s.markedEntityIds.length > 0)
  const themeId = useThemeStore(s => s.activeThemeId)

  // Captured before any composer mounts (the composer switches the renderer's tone mapping off)
  const [baseToneMapping] = useState(() => gl.toneMapping)

  // --- Material uniforms ---
  useEffect(() => {
    const rad = THREE.MathUtils.degToRad(look.matcapAngle)
    lookUniforms.uLookMatcapCos.value = Math.cos(rad)
    lookUniforms.uLookMatcapSin.value = Math.sin(rad)
    lookUniforms.uLookBrightness.value = look.lookBrightness
    lookUniforms.uLookShadowLift.value = look.lookShadowLift
    lookUniforms.uLookRim.value = look.rimStrength
    lookUniforms.uLookRimPower.value = look.rimPower
    lookUniforms.uLookRimColor.value.set(look.rimMode === 'glow' ? 0xffffff : 0x000000)
    lookUniforms.uLookDepthFade.value = look.depthFade
  }, [look.matcapAngle, look.lookBrightness, look.lookShadowLift, look.rimStrength, look.rimPower, look.rimMode, look.depthFade])

  // Focus + context applies only while something is selected or marked
  useEffect(() => {
    lookUniforms.uLookDesat.value = hasSelection ? look.contextDesaturate : 0
    lookUniforms.uLookContextFade.value = hasSelection ? look.contextFade : 0
  }, [hasSelection, look.contextDesaturate, look.contextFade])

  // Fade target = the color behind the canvas; re-read when the theme changes (after its CSS applies)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const bg = readBackground(gl.domElement)
      if (bg) lookUniforms.uLookBg.value.setStyle(bg)
    })
    return () => cancelAnimationFrame(id)
  }, [gl, themeId])

  // Depth fade is anchored to the orbit pivot: it starts behind what you are looking at
  const pivot = useMemo(() => new THREE.Vector3(), [])
  useFrame(() => {
    if (look.depthFade <= 0) return
    const c = controls as unknown as { getTarget?: (out: THREE.Vector3) => THREE.Vector3 } | null
    if (c?.getTarget) c.getTarget(pivot)
    else pivot.set(0, 1, 0)
    const d = Math.max(camera.position.distanceTo(pivot), 1e-4)
    lookUniforms.uLookFadeNear.value = d * (1 + look.depthFadeStart)
    lookUniforms.uLookFadeFar.value = d * (1 + look.depthFadeStart + Math.max(look.depthFadeLength, 0.01))
  })

  if (!look.contoursEnabled && !look.aoEnabled) return null
  return <PostChain toneMapping={TONE_MAPPING_MODES[baseToneMapping] ?? null} />
}

function PostChain({ toneMapping }: { toneMapping: ToneMappingMode | null }) {
  const { scene, camera } = useThree()
  const p = useRenderStore(useShallow(s => ({
    contoursEnabled: s.contoursEnabled,
    contoursOnHover: s.contoursOnHover,
    contourSilhouette: s.contourSilhouette,
    contourCreases: s.contourCreases,
    contourThickness: s.contourThickness,
    contourDepthThreshold: s.contourDepthThreshold,
    contourCreaseAngle: s.contourCreaseAngle,
    contourHidden: s.contourHidden,
    aoEnabled: s.aoEnabled,
    aoRadius: s.aoRadius,
    aoIntensity: s.aoIntensity,
    aoHalfRes: s.aoHalfRes,
    postMultisampling: s.postMultisampling
  })))
  const hasSelection = useStore(s => s.selectedNodeId !== null)
  const hasHover = useStore(s => s.hoveredNodeId !== null)

  const contour = useMemo(() => new ContourEffect(scene, camera), [scene, camera])
  useEffect(() => () => contour.dispose(), [contour])

  useEffect(() => {
    contour.configure({
      thickness: p.contourThickness,
      depthThreshold: p.contourDepthThreshold,
      creaseAngleDeg: p.contourCreaseAngle,
      silhouette: p.contourSilhouette,
      creases: p.contourCreases,
      hiddenAlpha: HIDDEN_ALPHA[p.contourHidden],
      selectColor: HIGHLIGHT_SELECT_COLOR,
      hoverColor: HIGHLIGHT_HOVER_COLOR
    })
  }, [contour, p.contourThickness, p.contourDepthThreshold, p.contourCreaseAngle, p.contourSilhouette, p.contourCreases, p.contourHidden])

  // The highlight buffer is only drawn while there is something to outline
  useEffect(() => {
    contour.setTargets(p.contoursEnabled && hasSelection, p.contoursEnabled && p.contoursOnHover && hasHover)
  }, [contour, p.contoursEnabled, p.contoursOnHover, hasSelection, hasHover])

  return (
    <EffectComposer multisampling={p.postMultisampling}>
      {p.aoEnabled
        ? <N8AO halfRes={p.aoHalfRes} aoRadius={p.aoRadius} intensity={p.aoIntensity} distanceFalloff={1} quality="performance" />
        : <></>}
      {toneMapping !== null ? <ToneMapping mode={toneMapping} /> : <></>}
      {p.contoursEnabled ? <primitive object={contour} /> : <></>}
    </EffectComposer>
  )
}
