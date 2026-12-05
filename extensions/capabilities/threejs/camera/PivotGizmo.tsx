import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import type { CameraControls } from '@react-three/drei'
import * as THREE from 'three'
import { TILE, TILE_SCALE, arrowLoop, makeSolid, projectSolid, rotateLoop } from './slabDraw'
import type { DrawnSolid } from './slabDraw'
import { unitsPerPx, useNavInput } from './navInput'
import { SlabShape, navSvgStyle } from './SlabPad'

/**
 * Pivot tile: four thick arrows on the floor plane (world ±X, ±Z) plus two standing arrows (world ±Y),
 * drawn from the live camera's angle so the tile turns with the view. The standing arrows face the front
 * (world ±Z): from the front you see their arrow shape, from the side only their thin edge. Drag or scroll over an arrow to move the orbit pivot along its axis;
 * the camera follows. Both arrows of the hovered axis light up.
 */

// --- Shape (shape units) ----------------------------------------------
export const ARROW_GAP = 0.25     // center to an arrow's tail
export const ARROW_TIP = 1.4      // center to an arrow's tip
export const ARROW_SHAFT = 0.45
export const ARROW_HEAD_WIDTH = 1.0
export const ARROW_HEAD_LENGTH = 0.5
export const SLAB_THICKNESS = 0.55 // thick enough to grab when the floor is seen edge-on

// --- Motion -----------------------------------------------------------
/** 1 = the pivot moves one screen pixel per dragged pixel, at any zoom */
const PIVOT_SPEED = 1.0
/** Floor for an axis' on-screen length squared; stops an axis pointing at the camera from jumping */
const MIN_SCREEN_LEN_SQ = 0.25
/** Scroll over an arrow: screen pixels of pivot motion per wheel pixel (a mouse notch is ~100) */
const WHEEL_SPEED = 0.5

type Axis = 'x' | 'y' | 'z'

const AXIS_DIR: Record<Axis, THREE.Vector3> = {
  x: new THREE.Vector3(1, 0, 0),
  y: new THREE.Vector3(0, 1, 0),
  z: new THREE.Vector3(0, 0, 1)
}

/** Four arrows pointing out from the center: +x, +z, -x, -z */
export const FOUR_ARROW_LOOPS = [0, Math.PI / 2, Math.PI, -Math.PI / 2].map(angle =>
  rotateLoop(arrowLoop(ARROW_GAP, ARROW_TIP, ARROW_SHAFT, ARROW_HEAD_WIDTH, ARROW_HEAD_LENGTH), angle)
)
/**
 * Stands a floor slab up: its arrow direction (local x) → world Y, its width (local z) → world X,
 * its thickness (local y) → world Z. So the flat arrow face looks to the front.
 */
const STAND_UP = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0))
)
/** Same arrows as the floor ones, pointing +x and -x before being stood up (→ up and down) */
const UP_DOWN_LOOPS = [FOUR_ARROW_LOOPS[0], FOUR_ARROW_LOOPS[2]]

const ARROW_AXES: Axis[] = ['x', 'z', 'x', 'z', 'y', 'y']
const ARROW_SOLIDS = [...FOUR_ARROW_LOOPS, ...UP_DOWN_LOOPS].map(loop => makeSolid([loop], SLAB_THICKNESS))
/** Extra rotation per solid: none for floor arrows, stand-up for the up / down pair */
const ARROW_ROTATIONS = ARROW_AXES.map(axis => (axis === 'y' ? STAND_UP : null))

type DrawnArrow = DrawnSolid & { index: number; axis: Axis }

/** The axis' on-screen direction as a unit vector, flipped to point right (mostly horizontal) or up (mostly vertical) */
function screenDirection(cam: THREE.Camera, dir: THREE.Vector3): [number, number] {
  let ux = dir.dot(new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0))
  let uy = dir.dot(new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1))
  const len = Math.hypot(ux, uy) || 1
  ux /= len
  uy /= len
  return (Math.abs(ux) >= Math.abs(uy) ? ux : uy) < 0 ? [-ux, -uy] : [ux, uy]
}

/** Drag: move the pivot (and camera) along world direction `dir`; only mouse motion along its on-screen direction counts */
function dragPivot(controls: CameraControls, viewportHeight: number, dir: THREE.Vector3, dxPx: number, dyPx: number) {
  const cam = controls.camera
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
  const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1)

  const u = unitsPerPx(controls, viewportHeight) * PIVOT_SPEED
  const sx = dxPx * u
  const sy = -dyPx * u // screen y grows downward

  const px = dir.dot(right), py = dir.dot(up)
  const amount = (sx * px + sy * py) / Math.max(px * px + py * py, MIN_SCREEN_LEN_SQ)

  const target = controls.getTarget(new THREE.Vector3())
  target.addScaledVector(dir, amount)
  // moveTo shifts pivot and camera together, so the view slides along the axis
  controls.moveTo(target.x, target.y, target.z, true)
}

/** Scroll: horizontal swipe → move right on screen; scroll up → move up/forward on screen */
function scrollPivot(controls: CameraControls, viewportHeight: number, dir: THREE.Vector3, dx: number, dy: number) {
  const amountPx = (Math.abs(dx) > Math.abs(dy) ? dx : -dy) * WHEEL_SPEED
  const [ux, uy] = screenDirection(controls.camera, dir)
  dragPivot(controls, viewportHeight, dir, ux * amountPx, -uy * amountPx)
}

interface PivotGizmoProps {
  controlsRef: RefObject<CameraControls | null>
  /** The canvas container, for pixel → world conversion */
  containerRef: RefObject<HTMLDivElement | null>
}

/** Shared: run a pivot move with the live controls and canvas height, along a world direction */
const withControls = (
  { controlsRef, containerRef }: PivotGizmoProps,
  fn: typeof dragPivot,
  dir: THREE.Vector3,
  dx: number,
  dy: number
) => {
  const controls = controlsRef.current
  if (controls) fn(controls, containerRef.current?.clientHeight ?? 1, dir, dx, dy)
}

export function PivotGizmo(props: PivotGizmoProps) {
  const { controlsRef } = props
  const [drawn, setDrawn] = useState<DrawnArrow[]>([])

  const { active, dragging, svgProps, partProps } = useNavInput<Axis>({
    onDrag: (axis, dx, dy) => withControls(props, dragPivot, AXIS_DIR[axis], dx, dy),
    onWheel: (axis, dx, dy) => withControls(props, scrollPivot, AXIS_DIR[axis], dx, dy),
    navAction: 'pivot'
  })

  // Redraw only when the camera's angle changes
  useEffect(() => {
    let raf = 0
    const last = new THREE.Quaternion(NaN, NaN, NaN, NaN)
    const viewQuat = new THREE.Quaternion()
    const standingQuat = new THREE.Quaternion()
    const tick = () => {
      const cam = controlsRef.current?.camera
      if (cam && !cam.quaternion.equals(last)) {
        last.copy(cam.quaternion)
        viewQuat.copy(cam.quaternion).invert()
        standingQuat.copy(viewQuat).multiply(STAND_UP)
        setDrawn(
          ARROW_SOLIDS.map((s, index) => ({
            ...projectSolid(s, ARROW_ROTATIONS[index] ? standingQuat : viewQuat, TILE_SCALE),
            index,
            axis: ARROW_AXES[index]
          }))
            .sort((a, b) => a.depth - b.depth)
        )
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [controlsRef])

  return (
    <svg width={TILE} height={TILE} {...svgProps} style={navSvgStyle(dragging !== null)}>
      {drawn.map(a => (
        // Only the arrows catch the pointer, since each one belongs to an axis
        <g key={a.index} style={{ pointerEvents: 'visiblePainted' }} {...partProps(a.axis)}>
          <SlabShape drawn={a} lit={a.axis === active} />
        </g>
      ))}
    </svg>
  )
}
