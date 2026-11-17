import { BookOpen } from 'lucide-react'
import type { ExtensionManifest } from '../../types/engine'
import { InspectorPanel } from './InspectorPanel'

export const InspectorExtension: ExtensionManifest = {
  id: 'inspector',
  icon: BookOpen,
  label: 'Inspector',
  sidebarPanels: [
    {
      id: 'inspector',
      icon: BookOpen,
      label: 'Inspector',
      component: InspectorPanel,
      defaultPosition: 'right',
      pinned: true,
      order: 0
    }
  ]
}
