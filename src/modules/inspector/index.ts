import { BookOpen } from 'lucide-react'
import type { AppModule } from '../../types/module'
import { InspectorPanel } from './InspectorPanel'

export const InspectorModule: AppModule = {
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
