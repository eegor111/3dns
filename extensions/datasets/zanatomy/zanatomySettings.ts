import { Box } from 'lucide-react'
import type { Binding, ChunkMode, ColorMode, ExtensionSettingsSection, SettingSpec } from '@core/types'
import { bind, isSystemVisible, useStore } from '@core/store'
import { zanatomyGroups } from './zanatomyData'
import { useZAnatomyStore } from './zanatomyStore'

const datasetToggles: SettingSpec[] = zanatomyGroups.map((sys) => {
  const binding: Binding<boolean> = {
    useValue: () => useStore(s => isSystemVisible(s.visibleSystems, sys)),
    get: () => isSystemVisible(useStore.getState().visibleSystems, sys),
    set: (value) => useStore.getState().toggleSystem(sys.id, value)
  }
  return { kind: 'toggle', id: sys.id, label: sys.name.replace(/^\d+:\s*/, ''), bind: binding }
})

export const zanatomySettings: ExtensionSettingsSection = {
  id: 'zanatomy.model',
  label: 'Model (Z-Anatomy)',
  icon: Box,
  priority: -20,
  settings: [
    {
      kind: 'group', id: 'display', title: 'Display', children: [
        {
          kind: 'choice',
          id: 'chunkMode',
          label: 'Fidelity',
          options: [
            { value: 'core', label: 'Core', title: 'Essential structures only; fastest' },
            { value: 'anatomical', label: 'Anatomical', title: 'Also loads detail chunks' }
          ],
          bind: bind(useStore, 'chunkMode', (v: ChunkMode) => useStore.getState().setChunkMode(v))
        },
        {
          kind: 'choice',
          id: 'colorMode',
          label: 'Color mode',
          options: [
            { value: 'natural', label: 'Natural', title: 'Resting natural colors' },
            { value: 'functional', label: 'Functional', title: 'Action groups & functional regions' },
            { value: 'contrast', label: 'Contrast', title: 'Distinct colors for adjacent structures' },
            { value: 'simplified', label: 'Simplified', title: 'High-level tissue categories' }
          ],
          bind: bind(useStore, 'colorMode', (v: ColorMode) => useStore.getState().setColorMode(v))
        },
        {
          kind: 'toggle',
          id: 'linkEntities',
          label: 'Select left and right together',
          description: 'Selecting or hovering one side also highlights the other',
          bind: bind(useStore, 'linkEntities')
        },
        {
          kind: 'toggle',
          id: 'hideUnavailable',
          label: 'Hide unavailable entities in tree',
          description: 'Hide tree rows whose detail chunk is not loaded',
          bind: bind(useZAnatomyStore, 'hideUnavailable', (v) => useZAnatomyStore.getState().setHideUnavailable(v))
        }
      ]
    },
    {
      kind: 'group', id: 'startup', title: 'Load on startup', aside: 'Off saves resources', children: datasetToggles
    },
    {
      kind: 'group', id: 'developer', title: 'Developer', children: [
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
}
