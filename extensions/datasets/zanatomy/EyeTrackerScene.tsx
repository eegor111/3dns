import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { clearEntityRotations, setEntityRotation } from '@core/store'
import type { EntityNode } from '@core/types'
import { zanatomyGroups } from './zanatomyData'
import { useZAnatomyStore } from './zanatomyStore'

// Vertical clamp just short of the poles to avoid gimbal flip; horizontal yaw is unclamped (full 360°)
const MAX_PITCH = THREE.MathUtils.degToRad(82)
// Seconds to linger on a stopped pointer before making eye contact with the user (camera)
const POINTER_LINGER_SEC = 0.85

interface EyeRigData {
  leftIds: string[]
  rightIds: string[]
  leftPivot: [number, number, number]
  rightPivot: [number, number, number]
}

function findNodeById(nodes: EntityNode[], id: string): EntityNode | null {
  for (const node of nodes) {
    if (node.id === id) return node
    if (node.children) {
      const found = findNodeById(node.children, id)
      if (found) return found
    }
  }
  return null
}

function collectEyeballRig(): EyeRigData | null {
  const eyeballFolder = findNodeById(zanatomyGroups, 'Eyeball.g')
  if (!eyeballFolder) return null

  const leftIds: string[] = []
  const rightIds: string[] = []
  let leftPivot: [number, number, number] | null = null
  let rightPivot: [number, number, number] | null = null

  const walk = (node: EntityNode) => {
    if (node.type === 'mesh') {
      if (node.side === 'left' || node.id.endsWith('.l')) {
        leftIds.push(node.id)
        if (node.id === 'Sclera.l' && node.center) leftPivot = node.center
      } else if (node.side === 'right' || node.id.endsWith('.r')) {
        rightIds.push(node.id)
        if (node.id === 'Sclera.r' && node.center) rightPivot = node.center
      }
    }
    node.children?.forEach(walk)
  }
  walk(eyeballFolder)

  if (leftIds.length === 0 && rightIds.length === 0) return null
  return {
    leftIds,
    rightIds,
    leftPivot: leftPivot ?? [0.03055, 1.5907, 0.06332],
    rightPivot: rightPivot ?? [-0.03055, 1.5907, 0.06332]
  }
}

/** Compute 360° gaze (pitch, yaw) in radians from an eye pivot toward any 3D world point (even behind the head) */
function computeEyeAngles(
  pivot: readonly [number, number, number],
  target: THREE.Vector3,
  out: { rx: number; ry: number }
): void {
  const dx = target.x - pivot[0]
  const dy = target.y - pivot[1]
  const dz = target.z - pivot[2]

  out.ry = Math.atan2(dx, dz)
  out.rx = THREE.MathUtils.clamp(-Math.atan2(dy, Math.hypot(dx, dz)), -MAX_PITCH, MAX_PITCH)
}

/** Shortest signed angle difference in [-PI, PI] so 360° yaw wraps smoothly across behind-the-head */
function shortestAngleDelta(target: number, current: number): number {
  let d = target - current
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return d
}

interface EyeSpring {
  rx: number
  ry: number
  vrx: number
  vry: number
}

/**
 * Second-order spring integrator for natural oculomotor kinematics:
 * - Large target jumps use fast, slightly underdamped saccade dynamics (ballistic flick + subtle settle).
 * - Small continuous pointer motions use smooth-pursuit damping.
 */
function stepEyeSpring(
  s: EyeSpring,
  targetRx: number,
  targetRy: number,
  dt: number,
  isSaccade: boolean
): void {
  // Real human saccades snap in ~50–80 ms; smooth pursuit tracks briskly without sluggish lag
  const omega = isSaccade ? 54 : 30
  const zeta = isSaccade ? 0.78 : 0.92
  const k = omega * omega
  const c = 2 * zeta * omega

  // Sub-step at ~240 Hz so stiff saccade springs stay rock-solid even at 20 FPS
  const steps = Math.max(1, Math.ceil(dt * 240))
  const h = dt / steps
  for (let i = 0; i < steps; i++) {
    const arx = k * (targetRx - s.rx) - c * s.vrx
    const ary = k * shortestAngleDelta(targetRy, s.ry) - c * s.vry
    s.vrx += arx * h
    s.vry += ary * h
    s.rx += s.vrx * h
    s.ry += s.vry * h
  }
}

/**
 * Oculomotor eye-tracking scene component contributed by the Z-Anatomy extension.
 * Follows the pointer with binocular vergence, lingers briefly when the pointer stops,
 * then saccades to look directly at the user (camera) with subtle physiological microsaccades.
 */
export function EyeTrackerScene() {
  const enabled = useZAnatomyStore(s => s.eyeTracking)
  const rig = useMemo(() => collectEyeballRig(), [])

  if (!enabled || !rig) return null
  return <ActiveEyeTracker rig={rig} />
}

function ActiveEyeTracker({ rig }: { rig: EyeRigData }) {
  const { camera, gl } = useThree()

  const pointerRef = useRef({
    clientX: 0,
    clientY: 0,
    hasMoved: false,
    lastMoveAt: 0,
    isMoving: false
  })

  const stateRef = useRef({
    left: { rx: 0, ry: 0, vrx: 0, vry: 0 } as EyeSpring,
    right: { rx: 0, ry: 0, vrx: 0, vry: 0 } as EyeSpring,
    mode: 'user' as 'pointer' | 'user',
    saccadeUntil: 0,
    microRx: 0,
    microRy: 0,
    nextMicroAt: 1.8
  })

  // Scratch vectors (zero per-frame allocations)
  const scratch = useMemo(() => ({
    ndc: new THREE.Vector2(),
    raycaster: new THREE.Raycaster(),
    plane: new THREE.Plane(),
    planePoint: new THREE.Vector3(),
    planeNormal: new THREE.Vector3(),
    target: new THREE.Vector3(),
    eyeMid: new THREE.Vector3(
      (rig.leftPivot[0] + rig.rightPivot[0]) * 0.5,
      (rig.leftPivot[1] + rig.rightPivot[1]) * 0.5,
      (rig.leftPivot[2] + rig.rightPivot[2]) * 0.5
    ),
    leftAngles: { rx: 0, ry: 0 },
    rightAngles: { rx: 0, ry: 0 }
  }), [rig])

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const p = pointerRef.current
      const moved = Math.hypot(e.clientX - p.clientX, e.clientY - p.clientY)
      if (p.hasMoved && moved < 1.5) return
      p.clientX = e.clientX
      p.clientY = e.clientY
      p.hasMoved = true
      p.lastMoveAt = performance.now() * 0.001
      p.isMoving = true
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      clearEntityRotations(rig.leftIds)
      clearEntityRotations(rig.rightIds)
    }
  }, [rig])

  useFrame((rootState, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05)
    const now = performance.now() * 0.001
    const elapsed = rootState.clock.elapsedTime
    const p = pointerRef.current
    const st = stateRef.current

    const idleSec = p.hasMoved ? now - p.lastMoveAt : Infinity
    const nextMode: 'pointer' | 'user' = p.hasMoved && idleSec < POINTER_LINGER_SEC ? 'pointer' : 'user'

    // Trigger a crisp saccade whenever gaze shifts between the pointer and the user
    if (nextMode !== st.mode) {
      st.mode = nextMode
      st.saccadeUntil = elapsed + 0.22
    }

    // Subtle physiological microsaccades when fixating (lingering on static mouse or looking at user)
    const isFixating = !p.hasMoved || idleSec > 0.25
    if (isFixating && elapsed >= st.nextMicroAt) {
      const span = st.mode === 'user' ? 0.032 : 0.018 // ~1.8° when meeting gaze, ~1° when lingering
      st.microRy = (Math.random() * 2 - 1) * span
      st.microRx = (Math.random() * 2 - 1) * span * 0.65
      st.nextMicroAt = elapsed + 1.6 + Math.random() * 2.4
      st.saccadeUntil = Math.max(st.saccadeUntil, elapsed + 0.14)
    } else if (!isFixating) {
      st.microRx *= 0.85
      st.microRy *= 0.85
    }

    // Determine 3D fixation target
    if (st.mode === 'pointer') {
      const rect = gl.domElement.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        scratch.ndc.set(
          ((p.clientX - rect.left) / rect.width) * 2 - 1,
          -((p.clientY - rect.top) / rect.height) * 2 + 1
        )
        scratch.raycaster.setFromCamera(scratch.ndc, camera)

        // Intersect pointer ray with a virtual plane facing the camera, partway in front of the eyes
        const camDist = camera.position.distanceTo(scratch.eyeMid)
        const targetDistFromEyes = THREE.MathUtils.clamp(camDist * 0.55, 0.14, 0.75)
        scratch.planeNormal.subVectors(camera.position, scratch.eyeMid)
        if (scratch.planeNormal.lengthSq() < 1e-6) scratch.planeNormal.set(0, 0, 1)
        else scratch.planeNormal.normalize()

        scratch.planePoint.copy(scratch.eyeMid).addScaledVector(scratch.planeNormal, targetDistFromEyes)
        scratch.plane.setFromNormalAndCoplanarPoint(scratch.planeNormal, scratch.planePoint)

        const hit = scratch.raycaster.ray.intersectPlane(scratch.plane, scratch.target)
        if (!hit) {
          scratch.target.copy(camera.position)
        }
      } else {
        scratch.target.copy(camera.position)
      }
    } else {
      // Look directly at the user (camera eye)
      scratch.target.copy(camera.position)
    }

    computeEyeAngles(rig.leftPivot, scratch.target, scratch.leftAngles)
    computeEyeAngles(rig.rightPivot, scratch.target, scratch.rightAngles)

    const targetLeftRx = THREE.MathUtils.clamp(scratch.leftAngles.rx + st.microRx, -MAX_PITCH, MAX_PITCH)
    const targetLeftRy = scratch.leftAngles.ry + st.microRy
    const targetRightRx = THREE.MathUtils.clamp(scratch.rightAngles.rx + st.microRx, -MAX_PITCH, MAX_PITCH)
    const targetRightRy = scratch.rightAngles.ry + st.microRy

    // Engage fast saccade dynamics on crisp gaze shifts (~3.5°+)
    const angleGap = Math.max(
      Math.hypot(targetLeftRx - st.left.rx, shortestAngleDelta(targetLeftRy, st.left.ry)),
      Math.hypot(targetRightRx - st.right.rx, shortestAngleDelta(targetRightRy, st.right.ry))
    )
    if (angleGap > 0.06) {
      st.saccadeUntil = Math.max(st.saccadeUntil, elapsed + 0.14)
    }
    const isSaccade = elapsed < st.saccadeUntil

    stepEyeSpring(st.left, targetLeftRx, targetLeftRy, dt, isSaccade)
    stepEyeSpring(st.right, targetRightRx, targetRightRy, dt, isSaccade)

    for (const id of rig.leftIds) {
      setEntityRotation(id, rig.leftPivot, st.left.rx, st.left.ry, 0)
    }
    for (const id of rig.rightIds) {
      setEntityRotation(id, rig.rightPivot, st.right.rx, st.right.ry, 0)
    }
  })

  return null
}
