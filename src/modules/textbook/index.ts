import { BookOpen } from 'lucide-react'
import type { AppModule } from '../../types/engine'
import { TextbookInspectorCard } from './TextbookInspectorCard'
import { TextbookReaderCanvas } from './TextbookReaderCanvas'
import { TextbookPanel } from './TextbookPanel'
import { useTextbookStore } from './textbookStore'

export function hasTextbookPassage(entityId: string | null): boolean {
  if (!entityId) return false
  return useTextbookStore.getState().hasTextbookPassage(entityId)
}

/**
 * Textbook extension: peer-reviewed open textbook reader with linked 3D structures,
 * reflex arcs, and machine cross-validation flags. (Roadmap Task B3).
 */
export const TextbookModule: AppModule = {
  id: 'textbook',
  name: 'Textbook',
  label: 'Textbook',
  description: 'OpenStax peer-reviewed textbook reader with linked anatomical structures, reflex arcs, and cross-check flags.',
  icon: BookOpen,
  canvases: [
    {
      id: 'textbook-reader',
      label: 'Textbook Reader',
      icon: BookOpen,
      component: TextbookReaderCanvas
    }
  ],
  sidebarPanels: [
    {
      id: 'textbook',
      icon: BookOpen,
      label: 'Textbook',
      component: TextbookPanel,
      defaultPosition: 'right',
      order: 25
    }
  ],
  inspectorContributions: [
    {
      id: 'textbook.fragment',
      label: 'Textbook: OpenStax',
      opens: 'textbook-reader',
      priority: -5,
      predicate: hasTextbookPassage,
      component: TextbookInspectorCard
    }
  ],
  onActivate: () => {
    useTextbookStore.getState().load()
  }
}

export * from './textbookStore'
export * from './TextbookInspectorCard'
export * from './TextbookReaderCanvas'
export * from './TextbookPanel'
