import { ListTree } from 'lucide-react'
import type { ExtensionManifest } from '../../types/engine'
import { ExplorerPanel } from './ExplorerPanel'
import { explorerCommands } from './commands'
import { explorerSettings } from './explorerSettings'

export const ExplorerExtension: ExtensionManifest = {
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
