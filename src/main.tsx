import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ThemeProvider } from './theme/ThemeProvider.tsx'
import { useExtensionStore } from './store/extensionStore.ts'
import { resolveDiscoveredExtensions, type ExtensionModule } from './core/discoverExtensions.ts'
import { ExplorerExtension } from './components/explorer/index.ts'
import { InspectorExtension } from './components/inspector/index.ts'

// Built-in core workbench hosts (Explorer tree host & Inspector card host)
useExtensionStore.getState().registerExtension(ExplorerExtension)
useExtensionStore.getState().registerExtension(InspectorExtension)

// Auto-discover all extensions from `extensions/<name>/index.ts` and `extensions/<group>/<name>/index.ts`
// (e.g. `extensions/capabilities/<name>/index.ts` and `extensions/datasets/<name>/index.ts`)
const discoveredModules = import.meta.glob<ExtensionModule>(
  ['../extensions/*/index.ts', '../extensions/*/*/index.ts'],
  { eager: true }
)

for (const manifest of resolveDiscoveredExtensions(discoveredModules)) {
  useExtensionStore.getState().registerExtension(manifest, manifest.defaultActive ?? true)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>,
)
