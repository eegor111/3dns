import { useEffect, useRef, useState } from 'react'
import type { CameraControls } from '@react-three/drei'
import * as THREE from 'three'
import { useRenderStore } from '../renderStore'
import type { NavAction } from '../renderStore'

/**
 * Shared input handling for the navigation tiles: hover, drag and scroll.
 * `K` names the part of a tile that is active (a one-part tile uses a single key, the pivot tile uses its axes).
 */

/** World units per screen pixel at the pivot's depth → the same relative speed at every zoom */
export function unitsPerPx(controls: CameraControls, viewportHeight: number) {
  const cam = controls.camera as THREE.PerspectiveCamera
  const fov = THREE.MathUtils.degToRad(cam.fov ?? 50)
  return (2 * Math.max(controls.distance, 0.05) * Math.tan(fov / 2)) / Math.max(viewportHeight, 1)
}

interface NavInputOptions<K extends string> {
  /** Pixel motion while dragging part `key` */
  onDrag: (key: K, dx: number, dy: number) => void
  /** Wheel / two-finger motion in pixels while hovering part `key` (pinch is left to the viewport) */
  onWheel: (key: K, dx: number, dy: number) => void
  /** Which nav action the rest of the app should see while dragging */
  navAction: NavAction
}

export function useNavInput<K extends string>(options: NavInputOptions<K>) {
  const [hovered, setHovered] = useState<K | null>(null)
  const [dragging, setDragging] = useState<K | null>(null)
  const hoveredRef = useRef<K | null>(null)
  const draggingRef = useRef<K | null>(null)
  const svgRef = useRef<SVGSVGElement | null>(null)

  // Always call the latest callbacks without re-binding listeners
  const optionsRef = useRef(options)
  useEffect(() => { optionsRef.current = options })

  // Scroll while hovering takes over from the viewport.
  // Native listener because React's onWheel is passive and can't block the page from scrolling.
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const handle = (e: WheelEvent) => {
      const key = hoveredRef.current
      if (!key || e.ctrlKey) return // ctrl = touchpad pinch, left to the viewport
      e.preventDefault()
      e.stopPropagation()
      const lineScale = e.deltaMode === 1 ? 16 : 1 // Firefox reports lines, not pixels
      optionsRef.current.onWheel(key, e.deltaX * lineScale, e.deltaY * lineScale)
    }
    svg.addEventListener('wheel', handle, { passive: false })
    return () => svg.removeEventListener('wheel', handle)
  }, [])

  const endDrag = (e: React.PointerEvent) => {
    if (!draggingRef.current) return
    try { svgRef.current?.releasePointerCapture(e.pointerId) } catch { /* already released */ }
    draggingRef.current = null
    setDragging(null)
    useRenderStore.getState().setActiveNavAction(null)
  }

  /** Spread on the tile's <svg> */
  const svgProps = {
    ref: svgRef,
    onPointerMove: (e: React.PointerEvent) => {
      if (draggingRef.current) optionsRef.current.onDrag(draggingRef.current, e.movementX, e.movementY)
    },
    onPointerUp: endDrag,
    onPointerCancel: endDrag
  }

  /** Spread on the element(s) that make up part `key` */
  const partProps = (key: K) => ({
    onPointerEnter: () => { hoveredRef.current = key; setHovered(key) },
    onPointerLeave: () => {
      if (hoveredRef.current === key) hoveredRef.current = null
      setHovered(h => (h === key ? null : h))
    },
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return
      e.stopPropagation()
      e.preventDefault()
      svgRef.current?.setPointerCapture(e.pointerId)
      draggingRef.current = key
      setDragging(key)
      useRenderStore.getState().setActiveNavAction(optionsRef.current.navAction)
    }
  })

  return { active: dragging ?? hovered, dragging, svgProps, partProps }
}
