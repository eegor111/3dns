import * as THREE from 'three'

/**
 * Shared drawing helpers for the navigation tiles (pivot gizmo, orbit, move, zoom).
 * Shapes are flat outlines on the floor plane, extruded into thick slabs, then projected
 * to 2D SVG polygons from a given viewing angle (fixed, or the live camera's).
 */

/** A point on the floor plane: (x, z) */
export type P2 = [number, number]

export const SLAB_STYLE = {
  top: '#9a9a9a',
  side: '#5c5c5c',
  outline: '#151515',
  active: '#ffea00',
  outlineWidth: 1.5,
  activeOutlineWidth: 2.5
}

/** Tile size in px, and px per shape unit inside a tile */
export const TILE = 96
export const TILE_SCALE = 28

export const v3 = ([x, z]: P2, y: number) => new THREE.Vector3(x, y, z)

export interface Solid {
  /** First loop is the outer edge (counter-clockwise), any further loops are holes (clockwise) */
  loops: P2[][]
  /** Half thickness */
  h: number
  sides: { verts: THREE.Vector3[]; normal: THREE.Vector3 }[]
}

/** Extrude flat loops into a slab of the given thickness (0 = flat, no walls) */
export function makeSolid(loops: P2[][], thickness: number): Solid {
  const h = thickness / 2
  const sides: Solid['sides'] = []
  if (thickness > 0) for (const loop of loops) {
    loop.forEach((p, i) => {
      const q = loop[(i + 1) % loop.length]
      sides.push({
        verts: [v3(p, h), v3(q, h), v3(q, -h), v3(p, -h)],
        // Outward normal: counter-clockwise outer edge, or clockwise hole edge
        normal: new THREE.Vector3(q[1] - p[1], 0, -(q[0] - p[0])).normalize()
      })
    })
  }
  return { loops, h, sides }
}

/** Single arrow along +x, from `tail` to `tip`, counter-clockwise */
export function arrowLoop(tail: number, tip: number, shaftWidth: number, headWidth: number, headLength: number): P2[] {
  const n = tip - headLength
  const hw = headWidth / 2
  const sw = shaftWidth / 2
  return [[tip, 0], [n, hw], [n, sw], [tail, sw], [tail, -sw], [n, -sw], [n, -hw]]
}

/** Double-headed arrow along x, centered, counter-clockwise */
export function doubleArrowLoop(half: number, shaftWidth: number, headWidth: number, headLength: number): P2[] {
  const n = half - headLength
  const hw = headWidth / 2
  const sw = shaftWidth / 2
  return [[half, 0], [n, hw], [n, sw], [-n, sw], [-n, hw], [-half, 0], [-n, -hw], [-n, -sw], [n, -sw], [n, -hw]]
}

/** Turn a loop around the vertical (keeps its winding) */
export function rotateLoop(loop: P2[], angle: number): P2[] {
  const c = Math.cos(angle), s = Math.sin(angle)
  return loop.map(([x, z]) => [x * c - z * s, x * s + z * c])
}

export function circleLoop(radius: number, segments: number, clockwise = false): P2[] {
  const pts: P2[] = []
  for (let i = 0; i < segments; i++) {
    const t = (i / segments) * Math.PI * 2
    pts.push([radius * Math.cos(t), radius * Math.sin(t)])
  }
  return clockwise ? pts.reverse() : pts
}

/** View rotation for a fixed tile: looking at the floor from the front, `pitchDeg` below the horizon */
export function viewFromPitch(pitchDeg: number): THREE.Quaternion {
  return new THREE.Quaternion()
    .setFromEuler(new THREE.Euler(-THREE.MathUtils.degToRad(pitchDeg), 0, 0))
    .invert()
}

export interface DrawnSolid {
  /** Walls facing the viewer, far → near */
  sides: string[]
  /** SVG path of the top or bottom face (whichever faces the viewer), holes included */
  cap: string | null
  /** For sorting several solids: larger = nearer */
  depth: number
}

/**
 * Project a solid to tile-space SVG geometry.
 * @param viewQuat inverse of the viewer's orientation
 * @param perspective viewer distance in shape units (0 = flat orthographic)
 * @param box size in px of the square it's drawn into
 */
export function projectSolid(solid: Solid, viewQuat: THREE.Quaternion, scale: number, perspective = 0, box = TILE): DrawnSolid {
  const c = box / 2
  const eye = new THREE.Vector3(0, 0, perspective > 0 ? perspective : 1e6)
  const toView = (p: THREE.Vector3) => p.clone().applyQuaternion(viewQuat)
  const screen = (v: THREE.Vector3) => {
    const k = perspective > 0 ? perspective / (perspective - v.z) : 1
    return `${(c + v.x * scale * k).toFixed(1)},${(c - v.y * scale * k).toFixed(1)}`
  }
  const average = (vs: THREE.Vector3[]) => vs.reduce((a, v) => a.add(v), new THREE.Vector3()).divideScalar(vs.length)
  const faces = (center: THREE.Vector3, normal: THREE.Vector3) =>
    toView(normal).dot(eye.clone().sub(center)) > 1e-6

  const walls: { points: string; depth: number }[] = []
  for (const side of solid.sides) {
    const vs = side.verts.map(toView)
    const center = average(vs)
    if (!faces(center, side.normal)) continue
    walls.push({ points: vs.map(screen).join(' '), depth: center.z })
  }
  walls.sort((a, b) => a.depth - b.depth)

  const outer = solid.loops[0]
  const capCenter = (y: number) => average(outer.map(p => toView(v3(p, y))))
  const capY = faces(capCenter(solid.h), new THREE.Vector3(0, 1, 0)) ? solid.h
    : faces(capCenter(-solid.h), new THREE.Vector3(0, -1, 0)) ? -solid.h
    : null
  const cap = capY === null ? null
    : solid.loops.map(loop => 'M' + loop.map(p => screen(toView(v3(p, capY)))).join(' L') + ' Z').join(' ')

  return { sides: walls.map(w => w.points), cap, depth: capCenter(0).z }
}
