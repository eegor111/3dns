import { ListTree } from 'lucide-react'
import type { ExtensionSidebarPanel } from '../../types/engine'
import { ExplorerPanel } from './ExplorerPanel'

export { explorerCommands } from './commands'
export { explorerSettings } from './explorerSettings'

/** Built-in Core Explorer workbench panel (left sidebar, pinned). */
export const explorerPanel: ExtensionSidebarPanel = {
  id: 'explorer',
  icon: ListTree,
  label: 'Explorer',
  component: ExplorerPanel,
  defaultPosition: 'left',
  pinned: true,
  order: 0
}
