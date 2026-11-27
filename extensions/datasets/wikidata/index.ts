import { Database } from 'lucide-react'
import type { ExtensionManifest } from '@core/types'
import { useTopicRegistry } from '@core/store'
import { WikidataCard } from './WikidataCard'
import { loadWikidataTree, resolveWikidataKey, useWikidataStore } from './wikidataStore'

/** Visible when the selected FIPAT key or 3D entity has a Wikidata mapping (or data isn't loaded yet). */
export function hasWikidataData(entityId: string | null): boolean {
  const key = resolveWikidataKey(entityId)
  if (!key) return false
  const { status, structures } = useWikidataStore.getState()
  if (status !== 'ready') return true
  return Boolean(structures[key])
}

/** Standalone Wikidata dataset extension (CC0-1.0). */
export const WikidataExtension: ExtensionManifest = {
  id: 'wikidata',
  name: 'Wikidata',
  label: 'Wikidata',
  description: 'Wikidata items, short CC0 descriptions, and cross-referenced anatomy IDs (FMA, UBERON, TA2, TA98) anchored to FIPAT keys.',
  icon: Database,
  defaultActive: true,
  explorerTrees: [
    {
      id: 'wikidata',
      label: 'Wikidata',
      order: 25,
      load: loadWikidataTree
    }
  ],
  inspectorContributions: [
    {
      id: 'wikidata.ids',
      label: 'Wikidata',
      icon: Database,
      priority: 15,
      predicate: hasWikidataData,
      component: WikidataCard
    }
  ],
  onDeactivate: () => {
    useTopicRegistry.getState().unregisterSourcesForExtension('wikidata')
  }
}

export default WikidataExtension
