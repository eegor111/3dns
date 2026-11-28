import { PersonStanding, SlidersHorizontal, Wrench } from 'lucide-react'
import type { ExtensionSettingsSection, SettingSpec } from '@core/types'
import { bind } from '@core/store'
import { useZAnatomyStore } from './zanatomyStore'

/** Chunk editor: dev builds only (it saves through the Vite dev server) */
const developerSettings: SettingSpec[] = import.meta.env.DEV
  ? [
      {
        kind: 'group', id: 'developer', title: 'Developer', icon: Wrench, children: [
          {
            kind: 'toggle',
            id: 'editChunkMode',
            label: 'Edit chunk mode',
            description: 'Reassign entities between core and detail chunks in the Explorer tree',
            bind: bind(useZAnatomyStore, 'editChunkMode', (v) => useZAnatomyStore.getState().setEditChunkMode(v))
          }
        ]
      }
    ]
  : []

/**
 * Z-Anatomy settings shown in Settings > Z-Anatomy.
 * Live display controls (fidelity, tissue palette, body systems, regions) live in the Z-Anatomy panel.
 */
export const zanatomySettings: ExtensionSettingsSection = {
  id: 'zanatomy',
  label: 'Z-Anatomy',
  icon: PersonStanding,
  priority: -20,
  settings: [
    {
      kind: 'group', id: 'tree', title: 'Tree', icon: SlidersHorizontal, children: [
        {
          kind: 'toggle',
          id: 'hideUnavailable',
          label: 'Hide unavailable entities in tree',
          description: 'Hide tree rows whose detail chunk is not loaded',
          bind: bind(useZAnatomyStore, 'hideUnavailable', (v) => useZAnatomyStore.getState().setHideUnavailable(v))
        }
      ]
    },
    ...developerSettings
  ]
}