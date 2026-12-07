import { useEffect, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useStore } from '@core/store'
import { useRenderStore } from './renderStore'
import { useCameraStore, HOME_VIEW } from './camera/cameraStore'

/** Padding applied to a target's radius when framing it (also used to predict the fly-in distance) */
export const FRAME_PADDING = 1.5

export function CameraController() {
  const targetBounds = useStore(state => state.targetBounds)
  const entityBounds = useStore(state => state.entityBounds)
  const resetViewTrigger = useRenderStore(state => state.resetViewTrigger)
  const { camera, controls, setEvents } = useThree()
  const prevResetRef = useRef(0)

  // Suppress 3D hover while the camera is moving or damping (drag, wheel, keyboard, nav tiles, fly-to)
  // and pause R3F raycasting during active pointer drags (clicks remain unaffected).
  useEffect(() => {
    if (!controls) return
    const ctrl = controls as unknown as {
      addEventListener?: (type: string, fn: () => void) => void
      removeEventListener?: (type: string, fn: () => void) => void
    }
    if (typeof ctrl.addEventListener !== 'function' || typeof ctrl.removeEventListener !== 'function') return

    let isPointerDragging = false
    let isCameraMoving = false
    let eventsPaused = false

    const syncHoverSuspended = () => {
      useStore.getState().setHoverSuspended(isCameraMoving || isPointerDragging)
    }

    const setMoving = (moving: boolean) => {
      isCameraMoving = moving
      useRenderStore.getState().setCameraMoving(moving)
      syncHoverSuspended()
      if (moving) {
        const s = useStore.getState()
        // Clear stale 3D hover without clobbering an active Explorer sidebar preview
        if (s.hoveredNodeId !== null && s.previewNodeId === null) {
          s.setHoveredNodeId(null)
        }
      }
    }

    const onControlStart = () => {
      isPointerDragging = true
      syncHoverSuspended()
    }

    const onControl = () => {
      if (isPointerDragging && !eventsPaused) {
        eventsPaused = true
        setEvents({ enabled: false })
      }
    }

    const onControlEnd = () => {
      isPointerDragging = false
      syncHoverSuspended()
      if (eventsPaused) {
        eventsPaused = false
        setEvents({ enabled: true })
      }
    }

    const onWake = () => setMoving(true)
    const onSettle = () => setMoving(false)

    ctrl.addEventListener('controlstart', onControlStart)
    ctrl.addEventListener('control', onControl)
    ctrl.addEventListener('controlend', onControlEnd)
    ctrl.addEventListener('wake', onWake)
    ctrl.addEventListener('rest', onSettle)
    ctrl.addEventListener('sleep', onSettle)
    window.addEventListener('blur', onControlEnd)

    return () => {
      ctrl.removeEventListener?.('controlstart', onControlStart)
      ctrl.removeEventListener?.('control', onControl)
      ctrl.removeEventListener?.('controlend', onControlEnd)
      ctrl.removeEventListener?.('wake', onWake)
      ctrl.removeEventListener?.('rest', onSettle)
      ctrl.removeEventListener?.('sleep', onSettle)
      window.removeEventListener('blur', onControlEnd)
      if (eventsPaused) setEvents({ enabled: true })
      useRenderStore.getState().setCameraMoving(false)
      useStore.getState().setHoverSuspended(false)
    }
  }, [controls, setEvents])
  const startedRef = useRef(false)

  // Start view: the controls' pivot defaults to the origin (the feet), so set it once when they appear
  useEffect(() => {
    if (!controls || startedRef.current) return
    const ctrl = controls as unknown as { setLookAt?: (cx: number, cy: number, cz: number, tx: number, ty: number, tz: number, enableTransition?: boolean) => void }
    if (typeof ctrl.setLookAt !== 'function') return
    startedRef.current = true
    ctrl.setLookAt(...HOME_VIEW.position, ...HOME_VIEW.target, false)
  }, [controls])

  // Keep the orbit pivot (target) inside the union of loaded entity bounds; the camera itself stays free
  useEffect(() => {
    if (!controls || typeof (controls as unknown as { setBoundary?: (b?: THREE.Box3) => void }).setBoundary !== 'function') return
    const box = new THREE.Box3()
    for (const b of Object.values(entityBounds)) {
      box.union(new THREE.Box3(new THREE.Vector3(...b.min), new THREE.Vector3(...b.max)))
    }
    ;(controls as unknown as { setBoundary: (b?: THREE.Box3) => void }).setBoundary(box.isEmpty() ? undefined : box)
  }, [controls, entityBounds])

  // Framing target bounds
  useEffect(() => {
    if (targetBounds && controls) {
      const center = new THREE.Vector3(...targetBounds.center)
      const paddingRadius = targetBounds.radius * FRAME_PADDING

      const ctrl = controls as unknown as { fitToSphere?: (s: THREE.Sphere, enableTransition?: boolean) => void; target?: THREE.Vector3; update?: () => void }

      if (typeof ctrl.fitToSphere === 'function') {
        const sphere = new THREE.Sphere(center, paddingRadius)
        ctrl.fitToSphere(sphere, true)
      } else {
        const fov = (camera as THREE.PerspectiveCamera).fov * (Math.PI / 180)
        const distance = Math.abs(paddingRadius / Math.sin(fov / 2))
        const direction = camera.position.clone().sub(center).normalize()
        if (direction.lengthSq() < 0.001) direction.set(0, 0, 1)
        const targetCamPos = center.clone().add(direction.multiplyScalar(distance))

        camera.position.copy(targetCamPos)
        if (ctrl.target) ctrl.target.copy(center)
        if (ctrl.update) ctrl.update()
      }
    }
  }, [targetBounds, camera, controls])

  // Reset view to standard anterior position
  useEffect(() => {
    if (resetViewTrigger > prevResetRef.current && controls) {
      prevResetRef.current = resetViewTrigger
      const ctrl = controls as unknown as { setLookAt?: (cx: number, cy: number, cz: number, tx: number, ty: number, tz: number, enableTransition?: boolean) => void }
      if (typeof ctrl.setLookAt === 'function') {
        ctrl.setLookAt(...HOME_VIEW.position, ...HOME_VIEW.target, true)
      }
    }
  }, [resetViewTrigger, controls])

  // Keyboard Navigation: WASD pan, Arrow keys rotate, +/- zoom, Shift = slow (BioDigital mapping)
  useEffect(() => {
    if (!controls) return
    let keyTimer: ReturnType<typeof setTimeout> | null = null

    const handleKeyDown = (e: KeyboardEvent) => {
      const cam = useCameraStore.getState()
      if (!cam.keyboardEnabled) return

      // Never hijack browser / app shortcuts (Ctrl/Cmd/Alt + key)
      if (e.ctrlKey || e.metaKey || e.altKey) return

      // Ignore if user is typing in an input, textarea, select or contentEditable
      const activeEl = document.activeElement
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          (activeEl as HTMLElement).isContentEditable)
      ) {
        return
      }

      const ctrl = controls as unknown as {
        distance?: number
        truck?: (x: number, y: number, enableTransition?: boolean) => void
        rotate?: (azimuth: number, polar: number, enableTransition?: boolean) => void
        dolly?: (distance: number, enableTransition?: boolean) => void
      }

      const dist = Math.max(ctrl.distance ?? 1.5, 0.05)
      const speedMult = e.shiftKey ? 0.3 : 1.0 // Shift = slow precision
      const panStep = dist * 0.05 * cam.keyboardPanSpeed * speedMult * (cam.invertPan ? -1 : 1)
      const rotStep = 0.04 * cam.keyboardOrbitSpeed * speedMult * (cam.invertOrbit ? -1 : 1)
      const zoomStep = dist * 0.12 * cam.keyboardZoomSpeed * speedMult * (cam.invertZoom ? -1 : 1)

      const panAxis = (xDir: number, yDir: number) => {
        if (typeof ctrl.truck === 'function') ctrl.truck(xDir * panStep, yDir * panStep, true)
        useRenderStore.getState().setActiveNavAction('pan')
      }
      const orbitAxis = (azDir: number, polDir: number) => {
        if (typeof ctrl.rotate === 'function') ctrl.rotate(azDir * rotStep, polDir * rotStep, true)
        useRenderStore.getState().setActiveNavAction('orbit')
      }

      const wasdOrbits = cam.keyboardLayout === 'wasd-orbit'
      let handled = false

      // 1. WASD (pan by default, or orbit when swapped)
      if (e.code === 'KeyW') {
        if (wasdOrbits) orbitAxis(0, -1)
        else panAxis(0, -1) // truck(-y) moves camera up
        handled = true
      } else if (e.code === 'KeyS') {
        if (wasdOrbits) orbitAxis(0, 1)
        else panAxis(0, 1) // truck(+y) moves camera down
        handled = true
      } else if (e.code === 'KeyA') {
        if (wasdOrbits) orbitAxis(-1, 0)
        else panAxis(-1, 0)
        handled = true
      } else if (e.code === 'KeyD') {
        if (wasdOrbits) orbitAxis(1, 0)
        else panAxis(1, 0)
        handled = true
      }

      // 2. Arrow keys (orbit by default, or pan when swapped)
      else if (e.code === 'ArrowLeft') {
        if (wasdOrbits) panAxis(-1, 0)
        else orbitAxis(-1, 0)
        handled = true
      } else if (e.code === 'ArrowRight') {
        if (wasdOrbits) panAxis(1, 0)
        else orbitAxis(1, 0)
        handled = true
      } else if (e.code === 'ArrowUp') {
        if (wasdOrbits) panAxis(0, -1)
        else orbitAxis(0, -1)
        handled = true
      } else if (e.code === 'ArrowDown') {
        if (wasdOrbits) panAxis(0, 1)
        else orbitAxis(0, 1)
        handled = true
      }

      // 3. +/- Dolly zoom
      else if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') {
        if (typeof ctrl.dolly === 'function') ctrl.dolly(zoomStep, true)
        useRenderStore.getState().setActiveNavAction('zoom')
        handled = true
      } else if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') {
        if (typeof ctrl.dolly === 'function') ctrl.dolly(-zoomStep, true)
        useRenderStore.getState().setActiveNavAction('zoom')
        handled = true
      }

      if (handled) {
        e.preventDefault()
        if (keyTimer) clearTimeout(keyTimer)
        keyTimer = setTimeout(() => {
          useRenderStore.getState().setActiveNavAction(null)
        }, 180)
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      const navCodes = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract']
      if (navCodes.includes(e.code) || ['+', '-', '=', '_'].includes(e.key)) {
        if (keyTimer) clearTimeout(keyTimer)
        keyTimer = setTimeout(() => {
          useRenderStore.getState().setActiveNavAction(null)
        }, 80)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      if (keyTimer) clearTimeout(keyTimer)
    }
  }, [controls])

  return null
}
