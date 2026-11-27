import { Compass, Layers, Palette, RotateCcw, Settings } from 'lucide-react'
import type { Binding, SettingSpec } from '@core/types'
import { ActionGrid, ControlGroup, IconButton, SettingsList } from '@core/ui'
import { bind, useLayoutStore, useStore } from '@core/store'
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
        bind: bind(useZAnatomyStore, 'colorMode', (v: ColorMode) => useZAnatomyStore.getState().setColorMode(v))
      },
      {
        kind: 'toggle',
        id: 'eyeTracking',
        label: 'Eyes follow pointer',
        description: 'Eyeballs track the pointer with human saccades, then meet your gaze when idle',
        bind: bind(useZAnatomyStore, 'eyeTracking', (v: boolean) => useZAnatomyStore.getState().setEyeTracking(v))
      }
    ]
  },
  {
    kind: 'group', id: 'systems', title: 'Body systems', icon: Layers, aside: 'Off saves RAM', children: systemToggles
  }
]

/** Live Z-Anatomy controls: fidelity, tissue palette, body systems, and region framing. */
export function ZAnatomyPanel() {
  const setTargetBounds = useStore(s => s.setTargetBounds)

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', fontFamily: 'var(--font-ui)' }}>
      <div
        style={{
          padding: '4px 8px',
          backgroundColor: 'var(--bg-header)',
          borderBottom: '1px solid var(--ui-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px'
        }}
      >
        <h3
          style={{
            margin: 0,
            fontSize: 'var(--text-xs)',
            fontWeight: 'var(--font-weight-medium)',
            textTransform: 'uppercase',
            letterSpacing: '1px',
            color: 'var(--text-secondary)'
          }}
        >
          Z-Anatomy
        </h3>
        <IconButton
          icon={Settings}
          label="Z-Anatomy settings"
          onTrigger={() => useLayoutStore.getState().openSettings('zanatomy')}
        />
      </div>

      <div
        style={{
          padding: '12px 12px 16px',
          overflowY: 'auto',
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'stretch',
          gap: '20px'
        }}
      >
        <SettingsList specs={zanatomyPanelSpecs} />

        <ControlGroup title="Body regions" icon={Compass}>
          <ActionGrid
            items={REGION_PRESETS.map(p => ({
              id: p.id,
              label: p.label,
              icon: p.icon,
              onTrigger: () => setTargetBounds({ center: p.center, radius: p.radius })
            }))}
          />
        </ControlGroup>
      </div>
    </div>
  )
}
