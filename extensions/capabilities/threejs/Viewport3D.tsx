import { Profiler, Suspense, useEffect, useMemo, useRef } from 'react'
import { Canvas } from '@react-three/fiber'
import { Bvh, CameraControls, ContactShadows } from '@react-three/drei'
import { useShallow } from 'zustand/react/shallow'
import * as THREE from 'three'
import { useStore, useActiveExtensions, useThemeStore } from '@core/store'
import { useRenderStore } from './renderStore'
import { useCameraStore, HOME_VIEW } from './camera/cameraStore'
import type { ScrollInput } from './camera/cameraStore'
import { CameraController } from './CameraController'
import { EntityRenderer } from './EntityRenderer'
import { GlobalLoader } from './GlobalLoader'
import { RenderPipeline } from './look/RenderPipeline'
import { CameraScene } from './camera/CameraScene'
import { NavControls } from './camera/NavControls'
import { cutFrameBounds } from './cutawayAnchor'
import { PerfProbe } from './perfProbe'
import { PerfMeter } from './perfMeter'
import { profileRender } from './perfHelpers'

const ACTION_ROTATE = 1 as const
const ACTION_TRUCK = 2 as const
const ACTION_DOLLY = 16 as const
const MIN_DOLLY_DISTANCE = 0.05
const MAX_DOLLY_DISTANCE = 20

/** Within half a pixel of a multiple of `step` */
const nearMultiple = (value: number, step: number) => {
  const r = value % step
  return r < 0.5 || step - r < 0.5
}

/**
 * Browsers don't say which device sent a wheel event, so in 'auto' this is a best guess:
 * - any sideways motion, or being mid touchpad gesture → touchpad
 * - line-based deltas (Firefox mouse wheel) → mouse
 * - Chrome / Edge legacy `wheelDeltaY` in whole notches of 120 → mouse
 * - otherwise the step, undone for screen / browser zoom, in whole steps of 50 or 120 → mouse
 * Some Windows touchpad drivers fake wheel notches; the 'Scroll input' setting pins the answer for those.
 */
function isMouseWheel(e: WheelEvent, inTouchpadGesture: boolean, mode: ScrollInput): boolean {
  if (mode !== 'auto') return mode === 'mouse'
  if (inTouchpadGesture || e.deltaX !== 0) return false
  if (e.deltaMode === 1) return true

  const legacy = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY
  if (typeof legacy === 'number' && legacy !== 0 && nearMultiple(Math.abs(legacy), 120)) return true

  // Zoom can scale the step either way depending on browser, so try both
  const dpr = window.devicePixelRatio || 1
  return [Math.abs(e.deltaY), Math.abs(e.deltaY) / dpr, Math.abs(e.deltaY) * dpr].some(
    dy => dy >= 50 && (nearMultiple(dy, 50) || nearMultiple(dy, 120))
  )
}

const pivotVec = new THREE.Vector3()
const selectionVec = new THREE.Vector3()

/**
 * Whether zoom aims at the cursor right now: the setting, except while the pivot still sits on the selection
 * (framed and not panned away). Then zoom goes straight in and the selection stays centred.
 * Orbit and plain zoom keep the pivot in place; panning moves it and ends the lock. 1 mm, as CameraScene's pivot line.
 */
function aimsAtCursor(controls: CameraControls): boolean {
  if (!useCameraStore.getState().dollyToCursor) return false
  const { selectedNodeId, targetBounds } = useStore.getState()
  const selection = cutFrameBounds(selectedNodeId, targetBounds)
  if (!selection) return true
  return controls.getTarget(pivotVec).distanceToSquared(selectionVec.fromArray(selection.center)) > 1e-6
}

/**
 * Dolly the camera closer/farther proportionally to current distance (never touching camera.zoom / FOV),
 * optionally shifting the pivot toward the pointer so zoom stays anchored under the cursor.
 */
function dollyByWheel(
  controls: CameraControls,
  rect: DOMRect,
  clientX: number,
  clientY: number,
  deltaY: number,
  factor: number,
  dollyToCursor: boolean,
  fovDeg: number
) {
  const clampedDelta = THREE.MathUtils.clamp(deltaY, -120, 120)
  const currentDist = Math.max(controls.distance, MIN_DOLLY_DISTANCE)
  const scale = Math.pow(0.95, -clampedDelta * factor)
  const targetDist = THREE.MathUtils.clamp(currentDist * scale, MIN_DOLLY_DISTANCE, MAX_DOLLY_DISTANCE)
  const dollyStep = currentDist - targetDist // positive = dolly in, negative = dolly out
  if (Math.abs(dollyStep) < 1e-6) return

  controls.dolly(dollyStep, true)

  if (dollyToCursor && rect.width > 0 && rect.height > 0) {
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1
    const halfH = currentDist * Math.tan(THREE.MathUtils.degToRad(fovDeg) * 0.5)
    const halfW = halfH * (rect.width / rect.height)
    const ratio = dollyStep / currentDist
    controls.truck(ndcX * halfW * ratio, -ndcY * halfH * ratio, true)
  }
}

/**
 * Three.js / React Three Fiber 3D WebGL canvas.
 * Owns Three.js <Canvas>, camera controls, render pipeline, entity renderer, and 3D HUD overlays.
 */
export function Viewport3D() {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const controlsRef = useRef<CameraControls | null>(null)
  const isModifierPressed = useRef(false)
  const wheelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastTouchpadTimeRef = useRef(0)
  const activeExtensions = useActiveExtensions()
  // Three.js can't read CSS variables, so resolve the theme role to a real colour
  const shadowColor = useThemeStore(s => s.activeTheme.getColor('bg-shell'))

  const {
    mouseDragPreset,
    invertOrbit,
    invertPan,
    invertZoom,
    mouseOrbitSpeed,
    mousePanSpeed,
    mouseZoomSpeed
  } = useCameraStore(useShallow(s => ({
    mouseDragPreset: s.mouseDragPreset,
    invertOrbit: s.invertOrbit,
    invertPan: s.invertPan,
    invertZoom: s.invertZoom,
    mouseOrbitSpeed: s.mouseOrbitSpeed,
    mousePanSpeed: s.mousePanSpeed,
    mouseZoomSpeed: s.mouseZoomSpeed
  })))

  const mouseButtons = useMemo(() => (
    mouseDragPreset === 'pan-orbit'
      ? { left: ACTION_TRUCK, right: ACTION_ROTATE, middle: ACTION_ROTATE, wheel: ACTION_DOLLY }
      : { left: ACTION_ROTATE, right: ACTION_TRUCK, middle: ACTION_TRUCK, wheel: ACTION_DOLLY }
  ), [mouseDragPreset])

  // Modifier key temporarily swaps left-drag between orbit and pan
  useEffect(() => {
    const getPrimaryLeft = () => (useCameraStore.getState().mouseDragPreset === 'pan-orbit' ? ACTION_TRUCK : ACTION_ROTATE)
    const getAlternateLeft = () => (useCameraStore.getState().mouseDragPreset === 'pan-orbit' ? ACTION_ROTATE : ACTION_TRUCK)

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.key === 'Shift' || e.key === 'Control') && !isModifierPressed.current) {
        isModifierPressed.current = true
        if (controlsRef.current) {
          controlsRef.current.mouseButtons.left = getAlternateLeft()
        }
      }
    }
    const handleKeyUp = (e: KeyboardEvent) => {
      if ((e.key === 'Shift' || e.key === 'Control') && isModifierPressed.current) {
        isModifierPressed.current = false
        if (controlsRef.current) {
          controlsRef.current.mouseButtons.left = getPrimaryLeft()
        }
      }
    }
    const handleGlobalPointerUp = () => {
      useRenderStore.getState().setActiveNavAction(null)
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('pointerup', handleGlobalPointerUp)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('pointerup', handleGlobalPointerUp)
      if (wheelTimerRef.current) clearTimeout(wheelTimerRef.current)
    }
  }, [])

  // Non-passive capture wheel listener: handles touchpad pinch (as dolly, never FOV zoom),
  // two-finger scroll (pan / orbit / dolly), and prevents browser page-zoom / back-swipe.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const handleWheel = (e: WheelEvent) => {
      const controls = controlsRef.current
      if (!controls) return
      // Scroll over the navigation tiles belongs to the tiles (pinch still zooms); never scroll the page
      if (!e.ctrlKey && (e.target as Element | null)?.closest?.('[data-nav-gizmo]')) {
        e.preventDefault()
        return
      }

      if (wheelTimerRef.current) clearTimeout(wheelTimerRef.current)
      const cam = useCameraStore.getState()
      const rect = el.getBoundingClientRect()
      // Capture phase: runs before camera-controls' own wheel listener reads this
      controls.dollyToCursor = aimsAtCursor(controls)

      // 1. Touchpad pinch-to-zoom (arrives as wheel + ctrlKey): ALWAYS dolly, never FOV zoom
      if (e.ctrlKey) {
        e.preventDefault()
        e.stopPropagation()
        lastTouchpadTimeRef.current = performance.now()
        const zoomDir = cam.invertZoom ? -1 : 1
        dollyByWheel(
          controls,
          rect,
          e.clientX,
          e.clientY,
          e.deltaY * zoomDir,
          0.06 * cam.touchpadPinchSpeed,
          controls.dollyToCursor,
          cam.fov
        )
        useRenderStore.getState().setActiveNavAction('zoom')
      } else {
        const now = performance.now()
        const inTouchpadGesture = now - lastTouchpadTimeRef.current < 200
        const looksLikeMouseWheel = isMouseWheel(e, inTouchpadGesture, cam.scrollInput)

        if (looksLikeMouseWheel && !e.shiftKey) {
          // Physical mouse wheel: let CameraControls handle native ACTION.DOLLY (uses mouseZoomSpeed & invertZoom)
          useRenderStore.getState().setActiveNavAction('zoom')
        } else {
          // Touchpad two-finger scroll (or Shift + mouse wheel pan)
          e.preventDefault()
          e.stopPropagation()
          if (!looksLikeMouseWheel) lastTouchpadTimeRef.current = now

          const h = Math.max(rect.height, 1)

          if (!looksLikeMouseWheel && cam.mouseDragPreset === 'pan-orbit') {
            // Two-finger orbits when Primary drag is set to Pan
            const orbitDir = cam.invertOrbit ? -1 : 1
            const rotScale = (2 * Math.PI * cam.touchpadScrollSpeed) / h
            controls.rotate(e.deltaX * orbitDir * rotScale, e.deltaY * orbitDir * rotScale, true)
            useRenderStore.getState().setActiveNavAction('orbit')
          } else {
            // Distance- and FOV-proportional pan matching camera-controls' own _truckInternal
            const panDir = cam.invertPan ? -1 : 1
            const targetDist = Math.max(controls.distance, MIN_DOLLY_DISTANCE) * Math.tan(THREE.MathUtils.degToRad(cam.fov) * 0.5)
            const panScale = (2 * cam.touchpadScrollSpeed * targetDist) / h
            controls.truck(e.deltaX * panDir * panScale, e.deltaY * panDir * panScale, true)
            useRenderStore.getState().setActiveNavAction('pan')
          }
        }
      }

      wheelTimerRef.current = setTimeout(() => {
        useRenderStore.getState().setActiveNavAction(null)
      }, 180)
    }

    el.addEventListener('wheel', handleWheel, { passive: false, capture: true })
    return () => {
      el.removeEventListener('wheel', handleWheel, { capture: true })
    }
  }, [])

  return (
    <div
      ref={containerRef}
      style={{ width: '100%', height: '100%', position: 'relative' }}
    >
      <Canvas
        onContextMenu={(e) => e.preventDefault()}
        onPointerDownCapture={(e) => {
          if (!controlsRef.current) return
          // Touchscreen pinch reads this too
          controlsRef.current.dollyToCursor = aimsAtCursor(controlsRef.current)
          const swapped = useCameraStore.getState().mouseDragPreset === 'pan-orbit'
          const primaryAction = swapped ? ACTION_TRUCK : ACTION_ROTATE
          const altAction = swapped ? ACTION_ROTATE : ACTION_TRUCK
          const primaryNav = swapped ? 'pan' : 'orbit'
          const altNav = swapped ? 'orbit' : 'pan'

          if (e.button === 1 || e.button === 2) {
            useRenderStore.getState().setActiveNavAction(altNav)
          } else if (e.button === 0) {
            const useAlt = e.shiftKey || e.ctrlKey
            controlsRef.current.mouseButtons.left = useAlt ? altAction : primaryAction
            useRenderStore.getState().setActiveNavAction(useAlt ? altNav : primaryNav)
          }
        }}
        onPointerUpCapture={() => {
          useRenderStore.getState().setActiveNavAction(null)
        }}
        camera={{ position: HOME_VIEW.position, near: 0.001, far: 100 }}
        onPointerMissed={(e) => {
          if (e.type === 'click' && (e as MouseEvent).detail === 2) {
            useStore.getState().setTargetBounds({ center: HOME_VIEW.target, radius: 1.0 })
          }
        }}
      >
        {/* Standard PBR Lighting */}
        <ambientLight intensity={0.6} />
        <directionalLight position={[10, 10, 10]} intensity={1.2} />
        <directionalLight position={[-10, 5, -10]} intensity={0.5} />

        {/* Dev-only timing probe (temporary diagnostics) */}
        <PerfProbe />
        <PerfMeter />
        <CameraController />
        {/* Look effects: material uniforms always; post chain only while a post effect is on */}
        <RenderPipeline />
        <ContactShadows frames={1} resolution={512} scale={130} blur={2} opacity={0.5} far={10} color={shadowColor} />

        <Suspense fallback={null}>
          {/* Main Entity Base - Visibility toggled via Settings panel.
              Outside <Bvh>: its click index is built in background workers (bvh/buildBvh.ts), not on mount. */}
          <Profiler id="EntityRenderer" onRender={profileRender}>
            <EntityRenderer />
          </Profiler>

          <Bvh firstHitOnly>
            {/* Built-in 3D Camera overlays (gizmo, grid, axes, reticle, bounds) */}
            <CameraScene />

            {/* Active Extensions 3D Scenes */}
            {activeExtensions.map(extension => {
              if (!extension.sceneComponent) return null
              return <extension.sceneComponent key={extension.id} />
            })}
          </Bvh>
        </Suspense>

        <CameraControls
          ref={controlsRef}
          makeDefault
          minDistance={MIN_DOLLY_DISTANCE}
          maxDistance={MAX_DOLLY_DISTANCE}
          minPolarAngle={0.05}
          maxPolarAngle={Math.PI - 0.05}
          azimuthRotateSpeed={(invertOrbit ? -1 : 1) * mouseOrbitSpeed}
          polarRotateSpeed={(invertOrbit ? -1 : 1) * mouseOrbitSpeed}
          truckSpeed={(invertPan ? -1 : 1) * 2 * mousePanSpeed}
          dollySpeed={(invertZoom ? -1 : 1) * mouseZoomSpeed}
          mouseButtons={mouseButtons}
          touches={{
            one: 64, // ACTION.TOUCH_ROTATE: 1-finger click-drag rotate
            two: 4096, // ACTION.TOUCH_DOLLY_TRUCK: 2-finger dolly and pan (never FOV zoom)
            three: 0, // ACTION.NONE
          }}
        />
      </Canvas>

      {/* 3D GLTF asset loading progress indicator */}
      <GlobalLoader />

      {/* Bryce-style navigation tiles: orbit, move, zoom, pivot (2D overlay, outside the 3D scene) */}
      <NavControls controlsRef={controlsRef} containerRef={containerRef} />

      {/* Floating controls on top of 3D canvas */}
      {activeExtensions.some(ext => ext.floatingControls) && (
        <div
          className="canvas-floating-controls"
          style={{
            position: 'absolute',
            bottom: '12px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 10,
            display: 'flex',
            gap: '8px',
            alignItems: 'center',
            pointerEvents: 'auto',
            backgroundColor: 'color-mix(in srgb, var(--bg-elevated) 80%, transparent)',
            backdropFilter: 'blur(8px)',
            border: '1px solid var(--ui-border)',
            borderRadius: '6px',
            padding: '4px 8px',
            boxShadow: '0 4px 12px var(--ui-shadow)'
          }}
        >
          {activeExtensions.map(extension => {
            if (!extension.floatingControls) return null
            return <extension.floatingControls key={extension.id} />
          })}
        </div>
      )}
    </div>
  )
}
