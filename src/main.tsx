import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ThemeProvider } from './theme/ThemeProvider.tsx'
import { useExtensionStore } from './store/extensionStore.ts'
import { ExplorerExtension } from './extensions/explorer/index.ts'
import { InspectorExtension } from './extensions/inspector/index.ts'
import { AgentExtension } from './extensions/agent/index.ts'
import { CameraExtension } from './extensions/camera/index.ts'
import { ConnectomeExtension } from './extensions/connectome/index.ts'
import { LookExtension } from './extensions/look/index.ts'
import { KnowledgeExtension } from './extensions/knowledge/index.ts'
import { OpenStaxExtension } from './extensions/openstax/index.ts'

// Auto-register core extensions on boot
useExtensionStore.getState().registerExtension(ExplorerExtension)
useExtensionStore.getState().registerExtension(InspectorExtension)
useExtensionStore.getState().registerExtension(AgentExtension)
useExtensionStore.getState().registerExtension(CameraExtension)
useExtensionStore.getState().registerExtension(ConnectomeExtension)
useExtensionStore.getState().registerExtension(LookExtension)
useExtensionStore.getState().registerExtension(KnowledgeExtension)
useExtensionStore.getState().registerExtension(OpenStaxExtension)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>,
)
