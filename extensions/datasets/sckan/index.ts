import { Route } from 'lucide-react'
import type { ExtensionManifest } from '@core/types'
import { SckanCard } from './SckanCard'
import { SCKAN_STATEMENTS_URL, hasSckanForEntity, useSckanStore } from './sckanStore'

/**
 * SCKAN extension (NIH SPARC Connectivity Knowledge Base): groups of nerve cells, where their cell
 * bodies sit, which nerves they run through and where they end. One source; bundle in bundles/sckan/.
 * Places keep native UBERON / InterLex IDs and reach 3D meshes through Core's crosswalk (ADR 0020).
 */
export const SckanExtension: ExtensionManifest = {
  id: 'sckan',
  name: 'SCKAN',
  description: 'Nerve-cell routes from brainstem and spinal cord to the organs (NIH SPARC): where each group starts, runs and ends, with the papers behind it.',
  icon: Route,
  statements: [{ url: SCKAN_STATEMENTS_URL }],
  onActivate: () => {
    void useSckanStore.getState().load()
  },
  onDeactivate: () => {
    if (useSckanStore.getState().litPopulationId) useSckanStore.getState().toggleLitPopulation(null)
  },
  inspectorContributions: [
    {
      id: 'sckan.routes',
      label: 'SCKAN',
      icon: Route,
      priority: 30,
      predicate: (entityId) => useSckanStore.getState().status !== 'ready' || hasSckanForEntity(entityId),
      component: SckanCard
    }
  ]
}

export default SckanExtension
