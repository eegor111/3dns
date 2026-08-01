import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { useEngineStore } from './store/engineStore.ts'
import { DataPipelineEngine } from './engines/data-pipeline/index.ts'

// Register engines eagerly (could also be done dynamically in the future)
useEngineStore.getState().registerEngine(DataPipelineEngine)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
