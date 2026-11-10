import { BookMarked } from 'lucide-react'
import type { AppModule } from '../../types/engine'
import { BoundlessInspectorCard } from './BoundlessInspectorCard'
import { useBoundlessStore } from './boundlessStore'

export function hasBoundlessPassage(entityId: string | null): boolean {
  if (!entityId) return false
  return useBoundlessStore.getState().hasPassage(entityId)
}

/**
 * Boundless Textbook extension: peer-reviewed open textbook (CC BY-SA 4.0),
 * providing independent neuroanatomical assertions and cross-source comparisons.
 * Adheres strictly to the "one module per source" rule.
 */
export const BoundlessModule: AppModule = {
  id: 'boundless',
  name: 'Boundless A&P',
  label: 'Boundless A&P',
  description: 'Boundless open textbook (CC BY-SA 4.0) with nuclear neuroanatomy assertions and multi-source cross-checks.',
  icon: BookMarked,
  inspectorContributions: [
    {
      id: 'boundless.fragment',
      label: 'Textbook: Boundless',
      opens: 'textbook-reader',
      priority: -4,
      predicate: hasBoundlessPassage,
      component: BoundlessInspectorCard
    }
  ],
  onActivate: () => {
    useBoundlessStore.getState().load()
  }
}

export * from './boundlessStore'
export * from './BoundlessInspectorCard'
