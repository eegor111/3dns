import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { useEngineStore } from './store/engineStore.ts'

// Only include developer engines if we are in development mode!
// The production Vite build will completely dead-code-eliminate this entire block,
// meaning the final online app will have ZERO overhead from the Data Pipeline Engine.
if (import.meta.env.DEV) {
  import('./engines/data-pipeline/index.ts').then(module => {
    useEngineStore.getState().registerEngine(module.DataPipelineEngine)
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
