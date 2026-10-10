import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ThemeProvider } from './theme/ThemeProvider.tsx'
import { useModuleStore } from './store/moduleStore.ts'
import { ExplorerModule } from './modules/explorer/index.ts'
import { InspectorModule } from './modules/inspector/index.ts'
import { AgentModule } from './modules/agent/index.ts'

// Auto-register core modules on boot
useModuleStore.getState().registerModule(ExplorerModule)
useModuleStore.getState().registerModule(InspectorModule)
useModuleStore.getState().registerModule(AgentModule)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>,
)
