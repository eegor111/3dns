import React, { useRef, useEffect } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { GizmoHelper, GizmoViewport, Grid, Line } from '@react-three/drei'
import { useShallow } from 'zustand/react/shallow'
import * as THREE from 'three'
import { useCameraStore } from './cameraStore'
import { useStore } from '../../store/useStore'

export const CameraScene: React.FC = () => {
  const {
    showAxes,
    showGrid,
    showGizmo,
    showVaporwaveChamber,
    showSelectionBounds,
    showTargetReticle,
    allowTilt,
    fov,
    dollyToCursor,
    smoothTime,
    autoRotate,
    autoRotateSpeed,
    rotateViewAction,
    setRotateViewAction
  } = useCameraStore(useShallow(state => ({
    showAxes: state.showAxes,
    showGrid: state.showGrid,
    showGizmo: state.showGizmo,
    showVaporwaveChamber: state.showVaporwaveChamber,
    showSelectionBounds: state.showSelectionBounds,
    showTargetReticle: state.showTargetReticle,
    allowTilt: state.allowTilt,
    fov: state.fov,
    dollyToCursor: state.dollyToCursor,
    smoothTime: state.smoothTime,
    autoRotate: state.autoRotate,
    autoRotateSpeed: state.autoRotateSpeed,
    rotateViewAction: state.rotateViewAction,
    setRotateViewAction: state.setRotateViewAction
  })))

  const setCameraTelemetry = useCameraStore(state => state.setCameraTelemetry)
  const targetBounds = useStore(state => state.targetBounds)
  const { camera, controls } = useThree()
  const lastUpdateRef = useRef<number>(0)
  const reticleGroupRef = useRef<THREE.Group>(null)
  const tempTargetVecRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 1.0, 0))

  // Sync CameraControls dynamic properties
  useEffect(() => {
    if (controls) {
      ;(controls as any).dollyToCursor = dollyToCursor
      ;(controls as any).smoothTime = smoothTime
      ;(controls as any).draggingSmoothTime = Math.min(smoothTime * 0.5, 0.2)
      ;(controls as any).minPolarAngle = allowTilt ? 0.05 : Math.PI / 2
      ;(controls as any).maxPolarAngle = allowTilt ? Math.PI - 0.05 : Math.PI / 2
    }
  }, [controls, dollyToCursor, smoothTime, allowTilt])

  // Handle snapping to standard anatomical angles (Anterior, Posterior, Lateral, Superior)
  useEffect(() => {
    if (rotateViewAction && controls && typeof (controls as any).rotateTo === 'function') {
      ;(controls as any).rotateTo(rotateViewAction.azimuth, rotateViewAction.polar, true)
      setRotateViewAction(null)
    }
  }, [rotateViewAction, controls, setRotateViewAction])

  // Update FOV if camera is perspective
  useEffect(() => {
    if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
      const pCam = camera as THREE.PerspectiveCamera
      if (pCam.fov !== fov) {
        pCam.fov = fov
        pCam.updateProjectionMatrix()
      }
    }
  }, [camera, fov])

  useFrame((_, delta) => {
    // 1. Auto-Rotate Turntable
    if (autoRotate && controls && typeof (controls as any).rotate === 'function') {
      ;(controls as any).rotate(delta * autoRotateSpeed * 0.7, 0, false)
    }

    // 2. Imperatively update target reticle position at native frame rate without React re-renders
    const t = tempTargetVecRef.current
    if (controls && (controls as any).getTarget) {
      ;(controls as any).getTarget(t)
    } else if (controls && (controls as any).target) {
      t.copy((controls as any).target)
    }
    if (reticleGroupRef.current) {
      reticleGroupRef.current.position.copy(t)
    }

    // 3. Throttled Telemetry Store Updates (~10fps, short-circuited when idle)
    const now = performance.now()
    if (now - lastUpdateRef.current > 100) {
      lastUpdateRef.current = now

      const pos: [number, number, number] = [
        parseFloat(camera.position.x.toFixed(2)),
        parseFloat(camera.position.y.toFixed(2)),
        parseFloat(camera.position.z.toFixed(2))
      ]

      const targetPos: [number, number, number] = [
        parseFloat(t.x.toFixed(2)),
        parseFloat(t.y.toFixed(2)),
        parseFloat(t.z.toFixed(2))
      ]

      setCameraTelemetry(pos, targetPos)
    }
  })

  // Extract selected bounds geometry
  const centerVec = targetBounds ? new THREE.Vector3(...targetBounds.center) : null
  const radiusVal = targetBounds ? Math.max(targetBounds.radius, 0.02) : 0

  return (
    <group>
      {/* 1. Vaporwave Laser Grid Chamber (Floor & Ceiling boundaries) */}
      {showVaporwaveChamber && (
        <group>
          {/* Ground Laser Grid: Neon Cyan with Hot Pink Subdivisions */}
          <Grid
            position={[0, -0.05, 0]}
            args={[16, 16]}
            cellSize={0.25}
            cellThickness={0.8}
            cellColor="#00ffff"
            sectionSize={1.0}
            sectionThickness={1.6}
            sectionColor="#ff007f"
            fadeDistance={25}
            fadeStrength={1.2}
          />

          {/* Ceiling Laser Grid: Inverted at Human Height (2.1m) in Neon Magenta & Cyan */}
          <Grid
            position={[0, 2.1, 0]}
            rotation={[Math.PI, 0, 0]}
            args={[16, 16]}
            cellSize={0.25}
            cellThickness={0.8}
            cellColor="#ff007f"
            sectionSize={1.0}
            sectionThickness={1.6}
            sectionColor="#00ffff"
            fadeDistance={25}
            fadeStrength={1.2}
          />
        </group>
      )}

      {/* 2. Selection Gizmos: Bounding Box, Bounding Sphere, Centroid & View Ray */}
      {showSelectionBounds && centerVec && (
        <group position={centerVec}>
          {/* Centroid: Bright glowing sphere marker */}
          <mesh>
            <sphereGeometry args={[Math.min(radiusVal * 0.08, 0.015), 16, 16]} />
            <meshBasicMaterial color="#00ffff" />
          </mesh>

          {/* Centroid 3D Crosshair */}
          <axesHelper args={[Math.min(radiusVal * 0.4, 0.08)]} />

          {/* Bounding Sphere Wireframe: Exact framing sphere used by Camera */}
          <mesh>
            <sphereGeometry args={[radiusVal, 24, 16]} />
            <meshBasicMaterial color="#ffea00" wireframe transparent opacity={0.35} />
          </mesh>

          {/* Bounding Box (AABB) Wireframe: Geometric cubic extent */}
          <mesh>
            <boxGeometry args={[radiusVal * 2, radiusVal * 2, radiusVal * 2]} />
            <meshBasicMaterial color="#00e5ff" wireframe transparent opacity={0.4} />
          </mesh>
        </group>
      )}

      {/* 3. Camera Sight Vector: Visual Ray from Camera Lens to Target Centroid */}
      {showSelectionBounds && centerVec && (
        <Line
          points={[camera.position, centerVec]}
          color="#ff007f"
          lineWidth={1.5}
          dashed
          dashScale={15}
          dashSize={0.08}
          gapSize={0.04}
          transparent
          opacity={0.5}
        />
      )}

      {/* 4. Camera Orbit Target Reticle: Shows the focal pivot point when panning */}
      {showTargetReticle && (
        <group ref={reticleGroupRef} position={[0, 1.0, 0]}>
          {/* Circular reticle ring */}
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.018, 0.024, 32]} />
            <meshBasicMaterial color="#ffea00" side={THREE.DoubleSide} transparent opacity={0.8} />
          </mesh>
          {/* Micro 3D crosshair */}
          <axesHelper args={[0.05]} />
        </group>
      )}

      {/* 5. Origin World Axes (XYZ) */}
      {showAxes && <axesHelper args={[1.5]} />}

      {/* 6. Standard Neutral Grid */}
      {showGrid && (
        <Grid
          position={[0, 0, 0]}
          args={[10, 10]}
          cellSize={0.2}
          cellThickness={0.6}
          cellColor="#3a3a3a"
          sectionSize={1.0}
          sectionThickness={1.2}
          sectionColor="#FFAA00"
          fadeDistance={15}
          fadeStrength={1.5}
        />
      )}

      {/* 7. Interactive Orientation Gizmo (Corner) */}
      {showGizmo && (
        <GizmoHelper alignment="bottom-right" margin={[80, 80]}>
          <GizmoViewport
            axisColors={['#ff4d4d', '#4dff4d', '#4d94ff']}
            labelColor="#ffffff"
          />
        </GizmoHelper>
      )}
    </group>
  )
}
