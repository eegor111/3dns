import { Network } from 'lucide-react'
import type { AppModule } from '../../types/engine'
import { ConnectomePanel } from './ConnectomePanel'
import { ConnectomeScene } from './ConnectomeScene'
import { ConnectomeInspectorCard } from './ConnectomeInspectorCard'
import { Connectome2DView } from './Connectome2DView'
import { connectomeSettings } from './connectomeSettings'

export const ConnectomeModule: AppModule = {
  id: 'connectome',
  name: 'Connectome',
  description: 'Brain connectome (82 regions, white-matter tracts) and peripheral nerve bundles, with a 2D graph view and density filtering.',
  icon: Network,
  sidebarPanels: [
    {
      id: 'connectome',
      icon: Network,
      label: 'Connectome',
      component: ConnectomePanel,
      defaultPosition: 'left'
    }
  ],
  canvases: [
    {
      id: 'connectome-2d',
      label: '2D Connectome',
      icon: Network,
      component: Connectome2DView
    }
  ],
  bottomPanels: [
    {
      id: 'connectome-2d-panel',
      label: '2D Connectome',
      icon: Network,
      component: Connectome2DView
    }
  ],
  sceneComponent: ConnectomeScene,
  settingsSection: connectomeSettings,
  inspectorContributions: [
    {
      id: 'connectome-telemetry',
      label: 'Connectome Telemetry',
      component: ConnectomeInspectorCard
    }
  ]
}

export * from './connectomeStore'
export * from './ConnectomePanel'
export * from './ConnectomeScene'
export * from './ConnectomeInspectorCard'
export * from './Connectome2DView'

