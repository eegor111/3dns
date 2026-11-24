import { useEffect, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useStore } from '@core/store'
import { useRenderStore } from './renderStore'

/** Padding applied to a target's radius when framing it (also used to predict the fly-in distance) */
export const FRAME_PADDING = 1.5

export function CameraController() {
  const targetBounds = useStore(state => state.targetBounds)
  const entityBounds = useStore(state => state.entityBounds)
  const resetViewTrigger = useRenderStore(state => state.resetViewTrigger)
  const { camera, controls } = useThree()
  const prevResetRef = useRef(0)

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
        ctrl.setLookAt(0, 1.0, 3, 0, 1.0, 0, true)
      }
    }
  }, [resetViewTrigger, controls])

  // Keyboard Navigation: WASD pan, Arrow keys rotate, +/- zoom, Shift = slow (BioDigital mapping)
  useEffect(() => {
    if (!controls) return
    let keyTimer: ReturnType<typeof setTimeout> | null = null

    const handleKeyDown = (e: KeyboardEvent) => {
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
        truck?: (x: number, y: number, enableTransition?: boolean) => void
        rotate?: (azimuth: number, polar: number, enableTransition?: boolean) => void
        dolly?: (distance: number, enableTransition?: boolean) => void
      }

      const isShift = e.shiftKey
      const basePan = 0.08
      const baseRot = 0.04
      const baseZoom = 0.25
      const speedMult = isShift ? 0.3 : 1.0 // Shift = slow

      let handled = false

      // 1. WASD Pan
      if (e.code === 'KeyW') {
        if (typeof ctrl.truck === 'function') ctrl.truck(0, basePan * speedMult, true)
        useRenderStore.getState().setActiveNavAction('pan')
        handled = true
      } else if (e.code === 'KeyS') {
        if (typeof ctrl.truck === 'function') ctrl.truck(0, -basePan * speedMult, true)
        useRenderStore.getState().setActiveNavAction('pan')
        handled = true
      } else if (e.code === 'KeyA') {
        if (typeof ctrl.truck === 'function') ctrl.truck(-basePan * speedMult, 0, true)
        useRenderStore.getState().setActiveNavAction('pan')
        handled = true
      } else if (e.code === 'KeyD') {
        if (typeof ctrl.truck === 'function') ctrl.truck(basePan * speedMult, 0, true)
        useRenderStore.getState().setActiveNavAction('pan')
        handled = true
      }

      // 2. Arrows Rotate
      else if (e.code === 'ArrowLeft') {
        if (typeof ctrl.rotate === 'function') ctrl.rotate(-baseRot * speedMult, 0, true)
        useRenderStore.getState().setActiveNavAction('orbit')
        handled = true
      } else if (e.code === 'ArrowRight') {
        if (typeof ctrl.rotate === 'function') ctrl.rotate(baseRot * speedMult, 0, true)
        useRenderStore.getState().setActiveNavAction('orbit')
        handled = true
      } else if (e.code === 'ArrowUp') {
        if (typeof ctrl.rotate === 'function') ctrl.rotate(0, -baseRot * speedMult, true)
        useRenderStore.getState().setActiveNavAction('orbit')
        handled = true
      } else if (e.code === 'ArrowDown') {
        if (typeof ctrl.rotate === 'function') ctrl.rotate(0, baseRot * speedMult, true)
        useRenderStore.getState().setActiveNavAction('orbit')
        handled = true
      }

      // 3. +/- Zoom
      else if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') {
        if (typeof ctrl.dolly === 'function') ctrl.dolly(baseZoom * speedMult, true)
        useRenderStore.getState().setActiveNavAction('zoom')
        handled = true
      } else if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') {
        if (typeof ctrl.dolly === 'function') ctrl.dolly(-baseZoom * speedMult, true)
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
