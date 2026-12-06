import { Layers, Palette } from 'lucide-react'
import type { Binding, SettingSpec } from '@core/types'
import { PanelShell, SettingsList } from '@core/ui'
import { bind } from '@core/store'
import { zanatomyGroups } from './zanatomyData'
import { isZAnatomySystemVisible, useZAnatomyStore, type ChunkMode, type ColorMode } from './zanatomyStore'

const systemToggles: SettingSpec[] = zanatomyGroups.map((sys) => {
  const binding: Binding<boolean> = {
    useValue: () => useZAnatomyStore(s => isZAnatomySystemVisible(s.visibleSystems, sys)),
    get: () => isZAnatomySystemVisible(useZAnatomyStore.getState().visibleSystems, sys),
    set: (value) => useZAnatomyStore.getState().toggleSystem(sys.id, value)
  }
  return { kind: 'toggle', id: sys.id, label: sys.name.replace(/^\d+:\s*/, ''), bind: binding }
})

const zanatomyPanelSpecs: SettingSpec[] = [
  {
    kind: 'group', id: 'display', title: 'Model display', icon: Palette, children: [
      {
        kind: 'choice',
        id: 'chunkMode',
        label: 'Detail level',
        disabled: 'To keep the app quick to load, only the essential 3D models are included for now',
        options: [
          { value: 'core', label: 'Essential', title: 'Main body parts only; loads fastest' },
          { value: 'anatomical', label: 'Full', title: 'Every small part too; slower to load' }
        ],
        bind: bind(useZAnatomyStore, 'chunkMode', (v: ChunkMode) => useZAnatomyStore.getState().setChunkMode(v))
      },
      {
        kind: 'choice',
        id: 'colorMode',
        label: 'Tissue palette',
        options: [
          { value: 'natural', label: 'Natural', title: 'Resting natural colors' },
          { value: 'functional', label: 'Functional', title: 'Action groups & functional regions' },
          { value: 'contrast', label: 'Contrast', title: 'Distinct colors for adjacent structures' },
          { value: 'simplified', label: 'Simplified', title: 'High-level tissue categories' }
        ],
        requires: ['threejs'],
        bind: bind(useZAnatomyStore, 'colorMode', (v: ColorMode) => useZAnatomyStore.getState().setColorMode(v))
      },
      {
        kind: 'toggle',
        id: 'eyeTracking',
        label: 'Eyes follow pointer',
        description: 'Eyeballs track the pointer with human saccades, then meet your gaze when idle',
        requires: ['threejs'],
        bind: bind(useZAnatomyStore, 'eyeTracking', (v: boolean) => useZAnatomyStore.getState().setEyeTracking(v))
      }
    ]
  },
  {
    kind: 'group', id: 'systems', title: 'Body systems', icon: Layers, aside: 'Off saves RAM', children: systemToggles
  }
]

/** Live Z-Anatomy controls: detail level (locked to essential), tissue palette, and body systems (all data, see specs above). */
export function ZAnatomyPanel() {
  return (
    <PanelShell title="Z-Anatomy" settingsId="zanatomy">
      <SettingsList specs={zanatomyPanelSpecs} scope="zanatomy.panel" />
    </PanelShell>
  )
}
