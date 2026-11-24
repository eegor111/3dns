import { ListTree } from 'lucide-react'
import type { ExtensionSettingsSection } from '../../types/engine'
import { bind } from '../../store/bind'
import { useStore } from '../../store/useStore'

export const explorerSettings: ExtensionSettingsSection = {
  id: 'explorer',
  label: 'Explorer',
  icon: ListTree,
  settings: [
    {
      kind: 'toggle',
      id: 'hideUnavailable',
      label: 'Hide unavailable entities',
      description: 'Hide tree rows whose 3D chunk is not loaded',
      bind: bind(useStore, 'hideUnavailable', (v) => useStore.getState().setHideUnavailable(v))
    },
    {
      kind: 'slider',
      id: 'hoverRestMs',
      label: 'X-ray hover delay',
      description: 'How long to rest on a row before the 3D view x-rays everything else. Higher is lighter on weak computers',
      min: 0,
      max: 600,
      step: 25,
      unit: 'ms',
      bind: bind(useStore, 'hoverRestMs', (v) => useStore.getState().setHoverRestMs(v))
    },
    {
      kind: 'group', id: 'developer', title: 'Developer', children: [
        {
          kind: 'toggle',
          id: 'editChunkMode',
          label: 'Edit chunk mode',
          description: 'Reassign entities between core and detail chunks in the tree',
          bind: bind(useStore, 'editChunkMode', (v) => useStore.getState().setEditChunkMode(v))
        }
      ]
    }
  ]
}
