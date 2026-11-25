import { Waypoints } from 'lucide-react'
import type { ExtensionManifest } from '@core/types'
import { EnigmaCard } from './EnigmaCard'
import {
  useEnigmaStore,
  findEnigmaNode,
  loadEnigmaTree,
  getEnigmaTreeItems,
  useEnigmaTreeRevision
} from './enigmaStore'

/**
 * ENIGMA extension: the brain's structural connections between 82 regions (ENIGMA Toolbox).
 * One source; bundle in bundles/enigma/. Inspector card + Explorer list of its 82 regions.
 */
export const EnigmaExtension: ExtensionManifest = {
  id: 'enigma',
  name: 'ENIGMA brain connections',
  description: 'Structural connections between 82 brain regions (ENIGMA Toolbox normative connectome).',
  icon: Waypoints,
  explorerTrees: [
    {
      id: 'enigma-regions',
      label: 'ENIGMA brain regions',
      order: 25,
      load: loadEnigmaTree,
      getItems: getEnigmaTreeItems,
      useRevision: useEnigmaTreeRevision
    }
  ],
  onActivate: () => {
    useEnigmaStore.getState().load()
  },
  inspectorContributions: [
    {
      id: 'enigma.connections',
      label: 'Brain connections · ENIGMA',
      predicate: (entityId) => Boolean(findEnigmaNode(useEnigmaStore.getState().nodes, entityId)),
      component: EnigmaCard
    }
  ]
}

export default EnigmaExtension
