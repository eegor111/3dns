/**
 * OpenStax extension bundle — CC-BY-NC-SA-4.0
 * Adapts openstax/osbooks-anatomy-physiology (public/data/text/openstax/).
 */
import { BookOpen } from 'lucide-react'
import type { ExtensionManifest } from '@core/types'
import { OpenStaxCard } from './OpenStaxCard'
import { OpenStaxPanel } from './OpenStaxPanel'
import { hasOpenStaxContext, useOpenStaxStore } from './openstaxStore'

/** OpenStax Anatomy and Physiology 2e extension (ADR 0012: one extension = one source) */
export const OpenStaxExtension: ExtensionManifest = {
  id: 'openstax',
  name: 'OpenStax Anatomy and Physiology 2e',
  label: 'OpenStax',
  description: 'OpenStax Anatomy and Physiology 2e textbook (CC BY-NC-SA 4.0): table of contents in Explorer, section reader, and Inspector snippets.',
  icon: BookOpen,
  explorerTrees: [
    {
      id: 'openstax-toc',
      label: 'OpenStax A&P 2e',
      order: 10,
      load: () => useOpenStaxStore.getState().loadTocTree()
    }
  ],
  sidebarPanels: [
    {
      id: 'openstax',
      icon: BookOpen,
      label: 'OpenStax',
      component: OpenStaxPanel,
      defaultPosition: 'right',
      order: 15
    }
  ],
  inspectorContributions: [
    {
      id: 'openstax.snippet',
      label: 'OpenStax A&P 2e',
      icon: BookOpen,
      priority: -5,
      predicate: hasOpenStaxContext,
      component: OpenStaxCard
    }
  ]
}

export default OpenStaxExtension
