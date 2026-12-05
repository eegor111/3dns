import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { perfRecord } from '@core/store'

/**
 * Dev-only 3D timing (temporary diagnostics, see src/utils/perfLog.ts).
 * - BVH: drei's <Bvh> assigns `geometry.computeBoundsTree = fn` then calls it; a prototype setter
 *   wraps that fn with a timer.
 * - Frames: wraps gl.render; any frame over 8 ms is logged with the number of shaders it compiled.
 */
if (import.meta.env.DEV) {
  const proto = THREE.BufferGeometry.prototype as unknown as Record<string, unknown>
  if (!Object.getOwnPropertyDescriptor(proto, 'computeBoundsTree')) {
    Object.defineProperty(proto, 'computeBoundsTree', {
      configurable: true,
      get: () => undefined,
      set(this: object, fn: (...args: unknown[]) => unknown) {
        Object.defineProperty(this, 'computeBoundsTree', {
          configurable: true,
          writable: true,
          value: function (this: unknown, ...args: unknown[]) {
            const t = performance.now()
            try {
              return fn.apply(this, args)
            } finally {
              perfRecord('BVH build', t)
            }
          }
        })
      }
    })
  }
}

export function PerfProbe() {
  const get = useThree(s => s.get)
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const gl = get().gl // read via get() so the lint rule allows patching it
    const orig = gl.render
    gl.render = function (scene: THREE.Object3D, camera: THREE.Camera) {
      const programsBefore = gl.info.programs?.length ?? 0
      const t = performance.now()
      orig.call(gl, scene, camera)
      const dt = performance.now() - t
      if (dt >= 8) {
        const added = (gl.info.programs?.length ?? 0) - programsBefore
        perfRecord(added > 0 ? `render frame (compiled ${added} shaders)` : 'render frame', t)
      }
    }
    return () => {
      gl.render = orig
    }
  }, [get])
  return null
}
