import type { ProfilerOnRenderCallback } from 'react'
import { perfRecord } from '@core/store'

// Dev-only timing helpers (temporary diagnostics, see src/utils/perfLog.ts)

/** useGLTF `extendLoader`: labels each GLB parse (download done -> scene built) in the perf log */
export function timeGltfParse(loader: unknown): void {
  if (!import.meta.env.DEV) return
  const l = loader as { parse: (...a: unknown[]) => void; __perfWrapped?: boolean }
  if (l.__perfWrapped) return
  l.__perfWrapped = true
  const orig = l.parse.bind(l)
  l.parse = (data: unknown, path: unknown, onLoad: unknown, onError: unknown) => {
    const t = performance.now()
    const mb = data instanceof ArrayBuffer ? ` (${(data.byteLength / 1e6).toFixed(1)} MB)` : ''
    orig(data, path, (gltf: unknown) => {
      perfRecord(`GLB parse${mb}`, t)
      ;(onLoad as (g: unknown) => void)(gltf)
    }, onError)
  }
}

/** React <Profiler> callback: logs renders of a subtree that took 8 ms or more */
export const profileRender: ProfilerOnRenderCallback = (id, phase, actualDuration, _base, startTime) => {
  if (actualDuration >= 8) perfRecord(`React render ${id} (${phase})`, startTime, startTime + actualDuration)
}
