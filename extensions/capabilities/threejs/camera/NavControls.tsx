import type { RefObject } from 'react'
import type { CameraControls } from '@react-three/drei'
import { useCameraStore } from './cameraStore'
import { NavButton, moveIcon, orbitIcon, zoomIcon } from './NavButton'
import { PivotGizmo } from './PivotGizmo'
import { TILE } from './slabDraw'
import { unitsPerPx } from './navInput'

/**
 * Bryce-style navigation on top of the canvas:
 * - bottom-left: round buttons Orbit · Move on the camera plane · Zoom
 * - bottom-right: the pivot gizmo (live-angle floor arrows) and, right of it, the pivot height arrow
 * Everything works by drag and by scroll / two-finger swipe while hovered.
 */

// --- Speeds -----------------------------------------------------------
/** Radians of orbit per dragged pixel (same feel as the old NavCluster) */
const ORBIT_SPEED = 0.008
/** Fraction of the current distance dollied per dragged pixel */
const ZOOM_SPEED = 0.006
/** Wheel pixels count for this much of a dragged pixel (a mouse notch is ~100) */
const WHEEL_TO_DRAG = 0.5
const WHEEL_TO_ORBIT = 0.25

/** Shared corner placement */
const corner = (side: 'left' | 'right'): React.CSSProperties => ({ position: 'absolute', bottom: 12, [side]: 12, zIndex: 15, userSelect: 'none' })

interface NavControlsProps {
  controlsRef: RefObject<CameraControls | null>
  containerRef: RefObject<HTMLDivElement | null>
}

export function NavControls({ controlsRef, containerRef }: NavControlsProps) {
  const showGizmo = useCameraStore(s => s.showGizmo)
  if (!showGizmo) return null

  const orbit = (dx: number, dy: number) => {
    const c = controlsRef.current
    if (!c) return
    const s = useCameraStore.getState()
    const k = ORBIT_SPEED * s.mouseOrbitSpeed * (s.invertOrbit ? -1 : 1)
    c.rotate(-dx * k, -dy * k, true)
  }

  // Drag right → camera moves right (same "grab and move" sense as the pivot arrows)
  const move = (dx: number, dy: number) => {
    const c = controlsRef.current
    if (!c) return
    const u = unitsPerPx(c, containerRef.current?.clientHeight ?? 1)
    c.truck(dx * u, dy * u, true)
  }

  // Drag up → dolly in
  const zoom = (dy: number) => {
    const c = controlsRef.current
    if (!c) return
    c.dolly(-dy * c.distance * ZOOM_SPEED, true)
  }

  /** Strongest direction of a wheel / swipe */
  const dominant = (dx: number, dy: number) => (Math.abs(dx) > Math.abs(dy) ? dx : dy)

  return (
    <>
      <div data-nav-gizmo style={{ ...corner('left'), display: 'flex', flexDirection: 'column', gap: 8 }}>
        <NavButton
          title="Orbit: drag, or scroll to turn around"
          icon={orbitIcon} navAction="orbit"
          onDrag={orbit}
          // Any scroll direction turns around horizontally; tilt is drag-only
          onWheel={(dx, dy) => orbit(dominant(dx, dy) * WHEEL_TO_ORBIT, 0)}
        />
        <NavButton
          title="Move on screen plane: drag or scroll"
          icon={moveIcon} navAction="pan"
          onDrag={move}
          onWheel={(dx, dy) => move(dx * WHEEL_TO_DRAG, dy * WHEEL_TO_DRAG)}
        />
        <NavButton
          title="Zoom: drag up/down or scroll"
          icon={zoomIcon} navAction="zoom"
          onDrag={(_dx, dy) => zoom(dy)}
          onWheel={(dx, dy) => zoom(dominant(dx, dy) * WHEEL_TO_DRAG)}
        />
      </div>

      <div data-nav-gizmo style={{ ...corner('right'), display: 'flex', gap: 8, height: TILE }}>
        <div title="Move pivot: drag or scroll an arrow">
          <PivotGizmo controlsRef={controlsRef} containerRef={containerRef} />
        </div>
      </div>
    </>
  )
}
