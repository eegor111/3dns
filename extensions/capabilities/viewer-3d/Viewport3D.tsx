import { Suspense, useEffect, useRef } from 'react'
import { Canvas } from '@react-three/fiber'
import { Bvh, CameraControls, ContactShadows } from '@react-three/drei'
import { useStore, useActiveExtensions } from '@core/store'
import { useRenderStore } from './renderStore'
import { CameraController } from './CameraController'
import { EntityRenderer } from './EntityRenderer'
import { GlobalLoader } from './GlobalLoader'
import { RenderPipeline } from './look/RenderPipeline'
import { NavCluster } from './NavCluster'
import { CameraScene } from './camera/CameraScene'

/**
 * 3D WebGL viewport canvas (transitional in src/components; moves to extensions/viewer-3d in Step 3).
 * Owns Three.js <Canvas>, camera controls, render pipeline, entity renderer, and 3D HUD overlays.
 */
export function Viewport3D() {
  const controlsRef = useRef<CameraControls | null>(null)
  const isModifierPressed = useRef(false)
  const wheelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const activeExtensions = useActiveExtensions()

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.key === 'Shift' || e.key === 'Control') && !isModifierPressed.current) {
        isModifierPressed.current = true
        if (controlsRef.current) {
          controlsRef.current.mouseButtons.left = 2 // TRUCK (Pan) on Shift/Ctrl + Left Click
        }
      }
    }
    const handleKeyUp = (e: KeyboardEvent) => {
      if ((e.key === 'Shift' || e.key === 'Control') && isModifierPressed.current) {
        isModifierPressed.current = false
        if (controlsRef.current) {
          controlsRef.current.mouseButtons.left = 1 // Back to ROTATE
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

  return (
    <div
      style={{ width: '100%', height: '100%', position: 'relative' }}
      onWheelCapture={(e) => {
        if (wheelTimerRef.current) clearTimeout(wheelTimerRef.current)

        if (e.ctrlKey) {
          // Touchpad pinch-to-zoom (arrives as wheel with ctrlKey)
          useRenderStore.getState().setActiveNavAction('zoom')
        } else {
          const isLikelyMouseWheel =
            e.deltaX === 0 &&
            (e.deltaMode === 1 || (Math.abs(e.deltaY) >= 50 && (e.deltaY % 100 === 0 || e.deltaY % 120 === 0)))
          if (isLikelyMouseWheel && !e.shiftKey) {
            useRenderStore.getState().setActiveNavAction('zoom')
          } else {
            // Touchpad two-finger scroll pan (or Shift + wheel pan)
            if (controlsRef.current && !isLikelyMouseWheel) {
              controlsRef.current.truck(-e.deltaX * 0.003, e.deltaY * 0.003, true)
              e.stopPropagation()
            }
            useRenderStore.getState().setActiveNavAction('pan')
          }
        }

        wheelTimerRef.current = setTimeout(() => {
          useRenderStore.getState().setActiveNavAction(null)
        }, 180)
      }}
    >
      <Canvas
        onContextMenu={(e) => e.preventDefault()}
        onPointerDownCapture={(e) => {
          if (controlsRef.current) {
            if (e.shiftKey || e.ctrlKey || e.button === 1 || e.button === 2) {
              controlsRef.current.mouseButtons.left = 2 // TRUCK (Pan)
              useRenderStore.getState().setActiveNavAction('pan')
            } else if (e.button === 0) {
              controlsRef.current.mouseButtons.left = 1 // ROTATE
              useRenderStore.getState().setActiveNavAction('orbit')
            }
          }
        }}
        onPointerUpCapture={() => {
          useRenderStore.getState().setActiveNavAction(null)
        }}
        camera={{ position: [0, 1.0, 3], near: 0.001, far: 100 }}
        onPointerMissed={(e) => {
          if (e.type === 'click' && (e as MouseEvent).detail === 2) {
            useStore.getState().setTargetBounds({ center: [0, 1.0, 0], radius: 1.0 })
          }
        }}
      >
        {/* Standard PBR Lighting */}
        <ambientLight intensity={0.6} />
        <directionalLight position={[10, 10, 10]} intensity={1.2} />
        <directionalLight position={[-10, 5, -10]} intensity={0.5} />

        <CameraController />
        {/* Look effects: material uniforms always; post chain only while a post effect is on */}
        <RenderPipeline />
        <ContactShadows frames={1} resolution={512} scale={130} blur={2} opacity={0.5} far={10} color="var(--bg-shell, #000000)" />

        <Suspense fallback={null}>
          <Bvh firstHitOnly>
            {/* Main Entity Base - Visibility toggled via Settings panel */}
            <EntityRenderer />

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
          minPolarAngle={0.05}
          maxPolarAngle={Math.PI - 0.05}
          mouseButtons={{
            left: 1, // ACTION.ROTATE: Left click drag rotates / orbits
            right: 2, // ACTION.TRUCK: Right click drag pans
            wheel: 16, // ACTION.DOLLY: Wheel zooms
            middle: 2, // ACTION.TRUCK: Middle click drag pans
          }}
          touches={{
            one: 64, // ACTION.TOUCH_ROTATE: 1-finger click-drag rotate
            two: 4096, // ACTION.TOUCH_DOLLY_TRUCK: 2-finger zoom and pan
            three: 0, // ACTION.NONE
          }}
        />
      </Canvas>

      {/* 3D GLTF asset loading progress indicator */}
      <GlobalLoader />

      {/* Blender-style on-canvas 3D navigation cluster */}
      <NavCluster controlsRef={controlsRef} />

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
