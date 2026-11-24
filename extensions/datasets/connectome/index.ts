import { Network } from 'lucide-react'
import type { ExtensionManifest } from '@core/types'
import { hierarchyData } from '@core/store'
import { findNodeAndPath } from '@core/store'
import { useConnectomeStore, nodeEntityIds } from './connectomeStore'
import { ConnectomePanel } from './ConnectomePanel'
import { ConnectomeScene } from './ConnectomeScene'
import { ConnectomeInspectorCard } from './ConnectomeInspectorCard'
import { Connectome2DView } from './Connectome2DView'
import { connectomeSettings } from './connectomeSettings'

export function hasConnectomeData(entityId: string | null): boolean {
  if (!entityId) return false
  const { nodes, nerveBundles } = useConnectomeStore.getState()
  const info = findNodeAndPath(hierarchyData, entityId)
  const name = info?.node?.name?.toLowerCase()

  const hasBundle = nerveBundles.some(c => 
    c.id === entityId ||
    (name && (
      c.name.toLowerCase().includes(name) ||
      name.includes(c.name.toLowerCase().replace(" (left)", "").replace(" (right)", "").trim())
    ))
  )
  if (hasBundle) return true

  const hasNode = nodes.some(n =>
    n.id === entityId ||
    nodeEntityIds(n).includes(entityId) ||
    (name && n.label.toLowerCase() === name)
  )
  return hasNode
}

export const ConnectomeExtension: ExtensionManifest = {
  id: 'connectome',
  name: 'Connectome',
  description: 'Brain connectome (82 regions, white-matter tracts) and peripheral nerve bundles, with a 2D graph view and density filtering.',
  icon: Network,
  // Deprecated (2026-11-17): being split into one extension per dataset (ENIGMA done: enigma extension).
  // Off by default; still available in Settings.
  defaultActive: false,
  sidebarPanels: [
    {
      id: 'connectome',
      icon: Network,
      label: 'Connectome',
      component: ConnectomePanel,
      defaultPosition: 'left',
      order: 10
    }
  ],
  canvases: [
    {
      id: 'connectome-2d',
      label: '2D Connectome',
      subtitle: 'Cytoscape.js Connectome',
      icon: Network,
      order: 10,
      component: Connectome2DView
    }
  ],
  sceneComponent: ConnectomeScene,
  settingsSection: connectomeSettings,
  inspectorContributions: [
    {
      id: 'connectome-telemetry',
      label: 'Connectome',
      opens: 'connectome',
      predicate: hasConnectomeData,
      component: ConnectomeInspectorCard
    }
  ]
}

export default ConnectomeExtension

export * from './connectomeStore'
export * from './ConnectomePanel'
export * from './ConnectomeScene'
export * from './ConnectomeInspectorCard'
export * from './Connectome2DView'

