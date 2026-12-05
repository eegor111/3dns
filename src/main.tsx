import { Profiler, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ThemeProvider } from './theme/ThemeProvider.tsx'
import { useExtensionStore } from './store/extensionStore.ts'
import { useCrosswalkStore } from './store/crosswalkRegistry.ts'
import { resolveDiscoveredExtensions, type ExtensionModule } from './core/discoverExtensions.ts'
import { installPerfProbe, perfMark, perfRecord } from './utils/perfLog.ts'
import { useStore } from './store/useStore.ts'

// Dev-only: time main-thread freezes, written to .temp/perf.log
installPerfProbe()
useStore.subscribe((s, prev) => {
  if (s.selectedNodeId !== prev.selectedNodeId && s.selectedNodeId) perfMark(`select ${s.selectedNodeId}`)
})

// Kick off non-blocking load of the Core identity crosswalk (ADR 0020)
void useCrosswalkStore.getState().load()

// Auto-discover all extensions from `extensions/<name>/index.ts` and `extensions/<group>/<name>/index.ts`
// (e.g. `extensions/capabilities/<name>/index.ts` and `extensions/datasets/<name>/index.ts`)
const discoveredModules = import.meta.glob<ExtensionModule>(
  ['../extensions/*/index.ts', '../extensions/*/*/index.ts'],
  { eager: true }
)

for (const manifest of resolveDiscoveredExtensions(discoveredModules)) {
  useExtensionStore.getState().registerExtension(manifest, manifest.defaultActive ?? true)
}

perfMark('React render start')
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      {/* Dev perf log: React render time of the whole UI (only renders >= 8 ms are logged) */}
      <Profiler id="App" onRender={(id, phase, actual, _base, start) => {
        if (actual >= 8) perfRecord(`React render ${id} (${phase})`, start, start + actual)
      }}>
        <App />
      </Profiler>
    </ThemeProvider>
  </StrictMode>,
)
