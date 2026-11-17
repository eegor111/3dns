import { BookOpen } from 'lucide-react'
import type { ExtensionManifest } from '../../types/engine'
import { hierarchyData } from '../../store/entityRegistry'
import { findNodeAndPath } from '../../utils/treeUtils'
import { KnowledgeCard } from './KnowledgeCard'
import { useKnowledgeStore } from './knowledgeStore'

export function hasKnowledgeData(entityId: string | null): boolean {
  if (!entityId) return false
  const key = findNodeAndPath(hierarchyData, entityId)?.node?.structure as string | undefined
  return Boolean(key)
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
      label: 'Summary',
      priority: -10,
      predicate: hasKnowledgeData,
      component: KnowledgeCard
    }
  ]
}
