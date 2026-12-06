import { BookOpen } from 'lucide-react'
import type { ExtensionManifest } from '@core/types'
import { useTopicRegistry } from '@core/store'
import { WikipediaCard } from './WikipediaCard'
import {
  findGroupArticle,
  loadWikipediaTree,
  resolveWikipediaKey,
  useWikipediaStore
} from './wikipediaStore'

/** Visible when the selected FIPAT key or 3D entity (or a parent group) has a Wikipedia link. */
export function hasWikipediaData(entityId: string | null): boolean {
  const key = resolveWikipediaKey(entityId)
  if (!key) return false
  const { status, links, articles } = useWikipediaStore.getState()
  if (status !== 'ready') return true
  return Boolean(links[key] || findGroupArticle(entityId, links, articles))
}

/** Standalone Wikipedia dataset extension (CC BY-SA 4.0). */
export const WikipediaExtension: ExtensionManifest = {
  id: 'wikipedia',
  name: 'Wikipedia',
  label: 'Wikipedia',
  description: 'English Wikipedia article links and plain-text summaries matched to canonical FIPAT keys and Wikidata items (CC BY-SA 4.0).',
  icon: BookOpen,
  defaultActive: true,
  explorerTrees: [
    {
      id: 'wikipedia',
      label: 'Wikipedia',
      order: 20,
      load: loadWikipediaTree
    }
  ],
  inspectorContributions: [
    {
      id: 'wikipedia.summary',
      label: 'Wikipedia',
      icon: BookOpen,
      priority: -10,
      predicate: hasWikipediaData,
      component: WikipediaCard
    }
  ],
  onDeactivate: () => {
    useTopicRegistry.getState().unregisterSourcesForExtension('wikipedia')
  }
}

export default WikipediaExtension
