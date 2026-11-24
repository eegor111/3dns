import { Palette, PanelsTopLeft } from 'lucide-react'
import type { ExtensionSettingsSection } from '../../types/engine'
import { bind } from '../../store/bind'
import { useLayoutStore } from '../../store/layoutStore'
import { useThemeStore } from '../../theme/themeStore'

/**
 * Settings tabs owned by the core shell (app-wide preferences), shown above extension tabs.
 * Domain-blind: model/dataset and rendering tabs are contributed by extensions.
 */

const themeOptions = Object.values(useThemeStore.getState().themes).map(t => ({ value: t.id, label: t.name }))

const appearance: ExtensionSettingsSection = {
  id: 'core.appearance',
  label: 'Appearance',
  icon: Palette,
  settings: [
    {
      kind: 'choice',
      id: 'theme',
      label: 'Theme',
      options: themeOptions,
      layout: 'dropdown',
      bind: bind(useThemeStore, 'activeThemeId', (id) => useThemeStore.getState().setTheme(id))
    }
  ]
}

const layout: ExtensionSettingsSection = {
  id: 'core.layout',
  label: 'Layout',
  icon: PanelsTopLeft,
  settings: [
    {
      kind: 'group', id: 'panels', title: 'Panels', children: [
        { kind: 'toggle', id: 'leftSidebar', label: 'Left sidebar', bind: bind(useLayoutStore, 'showLeftSidebar') },
        { kind: 'toggle', id: 'rightSidebar', label: 'Right sidebar', bind: bind(useLayoutStore, 'showRightSidebar') },
        { kind: 'toggle', id: 'bottomPanel', label: 'Bottom panel', bind: bind(useLayoutStore, 'showBottomPanel') },
        { kind: 'toggle', id: 'statusBar', label: 'Status bar', bind: bind(useLayoutStore, 'showStatusBar') },
        { kind: 'toggle', id: 'revealSelectionPanelOnSelect', label: 'Open right panel on select', description: 'Automatically reveal the pinned detail panel when selecting an item', bind: bind(useLayoutStore, 'revealSelectionPanelOnSelect') }
      ]
    },
    {
      kind: 'group', id: 'activityBars', title: 'Activity bars', children: [
        { kind: 'toggle', id: 'leftActivityBar', label: 'Left activity bar', bind: bind(useLayoutStore, 'showLeftActivityBar') },
        { kind: 'toggle', id: 'rightActivityBar', label: 'Right activity bar', bind: bind(useLayoutStore, 'showRightActivityBar') }
      ]
    }
  ]
}

export const coreSettingsSections: ExtensionSettingsSection[] = [appearance, layout]
