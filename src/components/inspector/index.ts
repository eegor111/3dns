import { BookOpen } from 'lucide-react'
import type { ExtensionSettingsSection, ExtensionSidebarPanel } from '../../types/engine'
import { bind } from '../../store/bind'
import { useLayoutStore } from '../../store/layoutStore'
import { InspectorPanel } from './InspectorPanel'

/** Built-in Core Inspector workbench panel (right sidebar, pinned). */
export const inspectorPanel: ExtensionSidebarPanel = {
  id: 'inspector',
  icon: BookOpen,
  label: 'Inspector',
  component: InspectorPanel,
  defaultPosition: 'right',
  pinned: true,
  order: 0
}

export const inspectorSettings: ExtensionSettingsSection = {
  id: 'core.inspector',
  label: 'Inspector',
  icon: BookOpen,
  settings: [
    {
      kind: 'toggle',
      id: 'revealSelectionPanelOnSelect',
      label: 'Open Inspector on select',
      description: 'Automatically reveal the Inspector sidebar when selecting an item',
      bind: bind(useLayoutStore, 'revealSelectionPanelOnSelect')
    }
  ]
}
