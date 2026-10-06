import { ListTree } from 'lucide-react'
import type { AppModule } from '../../types/module'
import { ExplorerPanel } from './ExplorerPanel'

export const ExplorerModule: AppModule = {
  id: 'explorer',
  icon: ListTree,
  label: 'Explorer',
  sidebarPanels: [
    {
      id: 'explorer',
      icon: ListTree,
      label: 'Explorer',
      component: ExplorerPanel,
      defaultPosition: 'left'
    }
  ]
}
