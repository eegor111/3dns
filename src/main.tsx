import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ThemeProvider } from './theme/ThemeProvider.tsx'
import { useModuleStore } from './store/moduleStore.ts'
import { ExplorerModule } from './modules/explorer/index.ts'
import { InspectorModule } from './modules/inspector/index.ts'
import { AgentModule } from './modules/agent/index.ts'
import { CameraModule } from './modules/camera/index.ts'
import { ConnectomeModule } from './modules/connectome/index.ts'
import { CircuitsModule } from './modules/circuits/index.ts'
import { BodyBaseModule } from './modules/body-base/index.ts'
import { LookModule } from './modules/look/index.ts'
import { KnowledgeModule } from './modules/knowledge/index.ts'
import { TextbookModule } from './modules/textbook/index.ts'
import { BoundlessModule } from './modules/boundless/index.ts'

// Auto-register core modules on boot
useModuleStore.getState().registerModule(ExplorerModule)
useModuleStore.getState().registerModule(InspectorModule)
useModuleStore.getState().registerModule(AgentModule)
useModuleStore.getState().registerModule(CameraModule)
useModuleStore.getState().registerModule(ConnectomeModule)
useModuleStore.getState().registerModule(BodyBaseModule)
useModuleStore.getState().registerModule(CircuitsModule)
useModuleStore.getState().registerModule(LookModule)
useModuleStore.getState().registerModule(KnowledgeModule)
useModuleStore.getState().registerModule(TextbookModule)
useModuleStore.getState().registerModule(BoundlessModule)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>,
)
