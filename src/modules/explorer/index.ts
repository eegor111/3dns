import { ListTree } from 'lucide-react'
import type { AppModule } from '../../types/module'
import { ExplorerPanel } from './ExplorerPanel'
import { explorerCommands } from './commands'
import { explorerSettings } from './explorerSettings'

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
      defaultPosition: 'left',
      pinned: true,
      order: 0
    }
  ],
  commands: explorerCommands,
  settingsSection: explorerSettings
}
