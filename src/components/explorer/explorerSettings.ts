import { ListTree } from 'lucide-react'
import type { ExtensionSettingsSection } from '../../types/engine'
import { bind } from '../../store/bind'
import { useStore } from '../../store/useStore'

export const explorerSettings: ExtensionSettingsSection = {
  id: 'core.explorer',
  label: 'Explorer',
  icon: ListTree,
  settings: [
    {
      kind: 'slider',
      id: 'hoverRestMs',
      label: 'X-ray hover delay',
      description: 'How long to rest on a row before the viewport isolates it. Higher is lighter on weak computers',
      min: 0,
      max: 600,
      step: 25,
      unit: 'ms',
      bind: bind(useStore, 'hoverRestMs', (v) => useStore.getState().setHoverRestMs(v))
    },
    {
      kind: 'toggle',
      id: 'linkEntities',
      label: 'Select left and right together',
      description: 'Selecting or hovering one side also highlights the other',
      bind: bind(useStore, 'linkEntities')
    }
  ]
}
