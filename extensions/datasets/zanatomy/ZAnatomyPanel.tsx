import { Compass, Layers, Palette, RotateCcw } from 'lucide-react'
import type { Binding, SettingSpec } from '@core/types'
import { PanelShell, SettingsList } from '@core/ui'
import { bind, useStore } from '@core/store'
import { zanatomyGroups } from './zanatomyData'
import { isZAnatomySystemVisible, useZAnatomyStore, type ChunkMode, type ColorMode } from './zanatomyStore'

const REGION_PRESETS: { id: string; label: string; icon?: typeof RotateCcw; center: [number, number, number]; radius: number }[] = [
  { id: 'whole', label: 'Whole body', icon: RotateCcw, center: [0, 1.0, 0], radius: 1.0 },
  { id: 'head', label: 'Head / Brain', center: [0, 1.6, 0], radius: 0.3 },
  { id: 'torso', label: 'Torso / Organs', center: [0, 1.1, 0], radius: 0.5 },
  { id: 'lower', label: 'Lower body', center: [0, 0.5, 0], radius: 0.6 }
]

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
        label: 'Fidelity',
        options: [
          { value: 'core', label: 'Core', title: 'Essential structures only; fastest' },
          { value: 'anatomical', label: 'Anatomical', title: 'Also loads detail chunks' }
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
  },
  {
    kind: 'group', id: 'regions', title: 'Body regions', icon: Compass, requires: ['threejs'], children: [
      {
        kind: 'actions',
        id: 'regionPresets',
        actions: REGION_PRESETS.map(p => ({
          id: p.id,
          label: p.label,
          icon: p.icon,
          run: () => useStore.getState().setTargetBounds({ center: p.center, radius: p.radius })
        }))
      }
    ]
  }
]

/** Live Z-Anatomy controls: fidelity, tissue palette, body systems, and region framing (all data, see specs above). */
export function ZAnatomyPanel() {
  return (
    <PanelShell title="Z-Anatomy" settingsId="zanatomy">
      <SettingsList specs={zanatomyPanelSpecs} scope="zanatomy.panel" />
    </PanelShell>
  )
}
