import { Waypoints } from 'lucide-react'
import type { ExtensionManifest } from '../../types/engine'
import { EnigmaCard } from './EnigmaCard'
import { useEnigmaStore, findEnigmaNode } from './enigmaStore'

/**
 * ENIGMA extension: the brain's structural connections between 82 regions (ENIGMA Toolbox).
 * One source; bundle in bundles/enigma/. For now: an Inspector card only.
 */
export const EnigmaExtension: ExtensionManifest = {
  id: 'enigma',
  name: 'ENIGMA brain connections',
  description: 'Structural connections between 82 brain regions (ENIGMA Toolbox normative connectome).',
  icon: Waypoints,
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
