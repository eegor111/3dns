import { Waypoints } from 'lucide-react'
import type { ExtensionManifest } from '@core/types'
import { EnigmaCard } from './EnigmaCard'
import { EnigmaPanel } from './EnigmaPanel'
import { EnigmaScene } from './EnigmaScene'
import { enigmaSettings } from './enigmaSettings'
import {
  useEnigmaStore,
  findEnigmaNode,
  loadEnigmaTree,
  getEnigmaTreeItems,
  useEnigmaTreeRevision
} from './enigmaStore'

/**
 * ENIGMA extension: structural connections between 82 brain regions (ENIGMA Toolbox).
 * One source; bundle in bundles/enigma/. Explorer tree, live panel, 3D overlay, Inspector card, and settings.
 */
export const EnigmaExtension: ExtensionManifest = {
  id: 'enigma',
  name: 'ENIGMA',
  description: 'Structural connections between 82 brain regions (ENIGMA Toolbox normative connectome).',
  icon: Waypoints,
  explorerTrees: [
    {
      id: 'enigma-regions',
      label: 'ENIGMA',
      order: 25,
      load: loadEnigmaTree,
      getItems: getEnigmaTreeItems,
      useRevision: useEnigmaTreeRevision
    }
  ],
  sidebarPanels: [
    {
      id: 'enigma',
      icon: Waypoints,
      label: 'ENIGMA',
      component: EnigmaPanel,
      defaultPosition: 'right',
      order: 14
    }
  ],
  sceneComponent: EnigmaScene,
  settingsSection: enigmaSettings,
  onActivate: () => {
    useEnigmaStore.getState().load()
  },
  inspectorContributions: [
    {
      id: 'enigma.connections',
      label: 'ENIGMA',
      icon: Waypoints,
      opens: 'enigma',
      predicate: (entityId) => Boolean(findEnigmaNode(useEnigmaStore.getState().nodes, entityId)),
      component: EnigmaCard
    }
  ]
}

export default EnigmaExtension
