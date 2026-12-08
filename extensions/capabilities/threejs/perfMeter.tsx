import { create } from 'zustand'
import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'

/**
 * Performance readouts for the status bar. Sampled in ~0.5 s windows; the store is written twice a second.
 * What a browser can honestly report (no real CPU %, no GPU memory):
 * - fps / frame ms: measured. Frames the R3F loop drew; capped by the screen's refresh rate.
 * - draw calls / triangles: measured. three.js renderer counters for the last frame.
 *   With post effects on, they may count only the last pass (unverified).
 * - JS heap: Chromium only (Chrome, Edge). JavaScript objects only, rounded by the browser;
 *   excludes GPU buffers and textures.
 * - Frozen %: Chromium only. Share of time the main thread was stuck in tasks over 50 ms.
 *   Undercounts: shorter tasks are invisible. A jank signal, not CPU usage.
 */
interface PerfState {
  fps: number | null
  frameMs: number | null
  drawCalls: number | null
  triangles: number | null
  /** null = browser doesn't expose it */
  heapMb: number | null
  /** null = browser doesn't expose it */
  frozenPct: number | null
}

const usePerfStore = create<PerfState>(() => ({
  fps: null, frameMs: null, drawCalls: null, triangles: null, heapMb: null, frozenPct: null
}))

const WINDOW_MS = 500

/** Chromium-only, non-standard */
const heapMb = (): number | null => {
  const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory
  return mem ? mem.usedJSHeapSize / 1048576 : null
}

const longTasksSupported = typeof PerformanceObserver !== 'undefined'
  && (PerformanceObserver.supportedEntryTypes ?? []).includes('longtask')

/** Lives inside <Canvas>. Samples every frame; publishes every WINDOW_MS. */
export function PerfMeter() {
  const frames = useRef(0)
  const start = useRef<number | null>(null)
  const longTaskMs = useRef(0)

  useEffect(() => {
    if (!longTasksSupported) return
    const obs = new PerformanceObserver(list => {
      for (const e of list.getEntries()) longTaskMs.current += e.duration
    })
    obs.observe({ type: 'longtask' })
    return () => obs.disconnect()
  }, [])

  useFrame(state => {
    const now = performance.now()
    if (start.current === null) {
      start.current = now
      return
    }
    frames.current++
    const elapsed = now - start.current
    if (elapsed < WINDOW_MS) return
    const info = state.gl.info.render
    usePerfStore.setState({
      fps: Math.round((frames.current * 1000) / elapsed),
      frameMs: elapsed / frames.current,
      drawCalls: info.calls,
      triangles: info.triangles,
      heapMb: heapMb(),
      frozenPct: longTasksSupported ? Math.min(100, (longTaskMs.current / elapsed) * 100) : null
    })
    frames.current = 0
    longTaskMs.current = 0
    start.current = now
  })
  return null
}

const compact = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${n}`

export function FpsStatusItem() {
  const fps = usePerfStore(s => s.fps)
  const frameMs = usePerfStore(s => s.frameMs)
  return (
    <span title="Measured. Frames the 3D view drew per second (capped by your screen's refresh rate) and average time between frames">
      {fps === null || frameMs === null ? '-- fps' : `${fps} fps · ${frameMs.toFixed(1)} ms`}
    </span>
  )
}

export function DrawStatusItem() {
  const calls = usePerfStore(s => s.drawCalls)
  const tris = usePerfStore(s => s.triangles)
  if (calls === null || tris === null) return null
  return (
    <span title="Measured. GPU draw calls and triangles in the last frame (with post effects on, may count only the last pass)">
      {`${calls} draws · ${compact(tris)} tris`}
    </span>
  )
}

export function HeapStatusItem() {
  const mb = usePerfStore(s => s.heapMb)
  if (mb === null) return null
  return (
    <span title="Estimate, Chrome/Edge only. Memory used by JavaScript objects, rounded by the browser. Excludes GPU buffers and textures, so the real total is higher">
      {`JS heap ≈ ${Math.round(mb)} MB`}
    </span>
  )
}

export function FrozenStatusItem() {
  const pct = usePerfStore(s => s.frozenPct)
  if (pct === null) return null
  return (
    <span title="Estimate, Chrome/Edge only. Share of time the page was frozen by tasks over 50 ms. Shorter stalls aren't counted. Not CPU usage">
      {`frozen ${Math.round(pct)}%`}
    </span>
  )
}
