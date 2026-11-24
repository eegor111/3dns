import { BookOpen } from 'lucide-react'
import type { ExtensionManifest } from '@core/types'
import { hierarchyData } from '@core/store'
import { findNodeAndPath } from '@core/store'
import { KnowledgeCard } from './KnowledgeCard'
import { useKnowledgeStore, findGroupArticle } from './knowledgeStore'

/** Visible when the structure (or a group above it) has a Wikipedia article, or it has a Wikidata item, or data isn't loaded yet. */
export function hasKnowledgeData(entityId: string | null): boolean {
  if (!entityId) return false
  const key = findNodeAndPath(hierarchyData, entityId)?.node?.structure as string | undefined
  if (!key) return false
  const { status, structures, wikipedia } = useKnowledgeStore.getState()
  if (status !== 'ready') return true
  const row = structures[key]
  return Boolean(row?.wikipedia || row?.wikidata || findGroupArticle(entityId, structures, wikipedia))
}

/** Sourced summaries and links out for the selected structure (ADR 0003) */
export const KnowledgeExtension: ExtensionManifest = {
  id: 'knowledge',
  icon: BookOpen,
  label: 'Knowledge',
  onActivate: () => {
    useKnowledgeStore.getState().load()
  },
  inspectorContributions: [
    {
      id: 'knowledge.summary',
      label: 'Wikipedia',
      priority: -10,
      predicate: hasKnowledgeData,
      component: KnowledgeCard
    }
  ]
}

export default KnowledgeExtension
