import { ListTree } from 'lucide-react'
import type { ModuleSettingsSection } from '../../types/engine'
import { bind } from '../../store/bind'
import { useStore } from '../../store/useStore'

export const explorerSettings: ModuleSettingsSection = {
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
