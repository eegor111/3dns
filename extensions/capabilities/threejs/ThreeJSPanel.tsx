import { useState } from 'react'
import { Activity, Aperture, Box, Compass, Eye, Laptop, Orbit, RotateCcw, Scissors, Settings } from 'lucide-react'
import type { SettingSpec } from '@core/types'
import { ActionGrid, ControlGroup, IconButton, SettingsList, Telemetry } from '@core/ui'
import { bind, read, useLayoutStore, useStore } from '@core/store'
import { useCameraStore } from './camera/cameraStore'
import { useRenderStore } from './renderStore'
import { lookSettings } from './look/lookSettings'

type ThreeJSTab = 'view' | 'shading'

const CARDINAL_VIEWS = [
  { id: 'front', label: 'Front', title: 'Front (+Z) view', azimuth: 0, polar: Math.PI / 2 },
  { id: 'back', label: 'Back', title: 'Back (-Z) view', azimuth: Math.PI, polar: Math.PI / 2 },
  { id: 'left', label: 'Left', title: 'Left (-X) view', azimuth: -Math.PI / 2, polar: Math.PI / 2 },
  { id: 'right', label: 'Right', title: 'Right (+X) view', azimuth: Math.PI / 2, polar: Math.PI / 2 },
  { id: 'top', label: 'Top', title: 'Top (+Y) view', azimuth: 0, polar: 0.05 },
  { id: 'bottom', label: 'Bottom', title: 'Bottom (-Y) view', azimuth: 0, polar: Math.PI - 0.05 }
]

const setFov = (fov: number) => useCameraStore.getState().setFov(fov)

const viewControlSpecs: SettingSpec[] = [
  {
    kind: 'group', id: 'cutaway', title: 'View cutaway', icon: Scissors, children: [
      { kind: 'toggle', id: 'cutawayEnabled', label: 'Cutaway', description: 'While something is selected, clear what blocks the view of it', bind: bind(useRenderStore, 'cutawayEnabled') },
      {
        kind: 'choice', id: 'cutawayMode', label: 'Method',
        description: 'Slice cuts along a plane; Front and Sight hide whole meshes without clipping',
        options: [
          { value: 'slice', label: 'Slice', title: 'Slice meshes along a camera-facing plane through the selection' },
          { value: 'hide-front', label: 'Front', title: 'Hide whole meshes whose center is in front of the selection (lighter on GPU)' },
          { value: 'hide-sight', label: 'Sight', title: 'Only hide whole meshes blocking the line of sight to the selection (lightest)' }
        ],
        showIf: bind(useRenderStore, 'cutawayEnabled'),
        bind: bind(useRenderStore, 'cutawayMode')
      },
      {
        kind: 'toggle', id: 'cutawayGhostEnabled', label: 'X-ray ghosts',
        description: 'Show cut-away meshes as translucent shells; turn off to hide them and save GPU work',
        showIf: bind(useRenderStore, 'cutawayEnabled'),
        bind: bind(useRenderStore, 'cutawayGhostEnabled')
      },
      { kind: 'slider', id: 'cutawayGhostOpacity', label: 'X-ray opacity', min: 0, max: 1, step: 0.05, showIf: read(useRenderStore, s => s.cutawayEnabled && s.cutawayGhostEnabled), bind: bind(useRenderStore, 'cutawayGhostOpacity') },
      { kind: 'slider', id: 'cutawayGhostFullAt', label: 'X-ray fully visible from', description: 'Camera distance, as a multiple of the distance that frames the selection', min: 0, max: 6, step: 0.1, unit: '×', showIf: read(useRenderStore, s => s.cutawayEnabled && s.cutawayGhostEnabled), bind: bind(useRenderStore, 'cutawayGhostFullAt') },
      { kind: 'slider', id: 'cutawayGhostGoneAt', label: 'X-ray gone at', description: 'Closer than this, what blocks the selection disappears completely', min: 0, max: 6, step: 0.1, unit: '×', showIf: read(useRenderStore, s => s.cutawayEnabled && s.cutawayGhostEnabled), bind: bind(useRenderStore, 'cutawayGhostGoneAt') }
    ]
  },
  {
    kind: 'group', id: 'overlays', title: 'Viewport overlays', icon: Eye, children: [
      { kind: 'toggle', id: 'chamber', label: 'Laser chamber', description: 'Floor grid at 0 m and ceiling at 2.1 m', bind: bind(useCameraStore, 'showVaporwaveChamber') },
      { kind: 'toggle', id: 'selectionBounds', label: 'Selection bounds', description: 'Bounding box, sphere and centroid of the selection', bind: bind(useCameraStore, 'showSelectionBounds') },
      { kind: 'toggle', id: 'cutawayHelper', label: 'Cutaway plane', description: 'Show the active cut plane, its anchor and offset from the pivot', bind: bind(useCameraStore, 'showCutawayHelper') },
      { kind: 'toggle', id: 'targetReticle', label: 'Orbit pivot reticle', description: 'Ring marking the point the camera orbits', bind: bind(useCameraStore, 'showTargetReticle') },
      { kind: 'toggle', id: 'gizmo', label: 'Orientation gizmo', description: 'Axes in the corner of the viewport', bind: bind(useCameraStore, 'showGizmo') },
      { kind: 'toggle', id: 'navCluster', label: 'Navigation cluster', description: 'On-canvas orbit, pan and zoom buttons', bind: bind(useRenderStore, 'showNavCluster') },
      { kind: 'toggle', id: 'axes', label: 'World origin axes', bind: bind(useCameraStore, 'showAxes') },
      { kind: 'toggle', id: 'grid', label: 'Ground grid', bind: bind(useCameraStore, 'showGrid') }
    ]
  },
  {
    kind: 'group', id: 'lens', title: 'Lens', icon: Aperture, children: [
      { kind: 'slider', id: 'fov', label: 'Field of view', min: 20, max: 90, step: 1, unit: '°', bind: bind(useCameraStore, 'fov') },
      {
        kind: 'actions', id: 'lensPresets', label: 'Lens presets', actions: [
          { id: 'tele', label: '85mm tele', title: '28° field of view', run: () => setFov(28) },
          { id: 'normal', label: '50mm normal', title: '50° field of view', run: () => setFov(50) },
          { id: 'wide', label: '24mm wide', title: '75° field of view', run: () => setFov(75) }
        ]
      }
    ]
  },
  {
    kind: 'group', id: 'turntable', title: 'Turntable', icon: Orbit, children: [
      { kind: 'toggle', id: 'autoRotate', label: 'Auto-rotate', description: 'Slowly revolves the view around the pivot', bind: bind(useCameraStore, 'autoRotate') },
      { kind: 'slider', id: 'autoRotateSpeed', label: 'Rotation speed', min: 0.2, max: 4, step: 0.1, unit: '×', showIf: bind(useCameraStore, 'autoRotate'), bind: bind(useCameraStore, 'autoRotateSpeed') }
    ]
  }
]

const TABS: { id: ThreeJSTab; label: string }[] = [
  { id: 'view', label: 'View' },
  { id: 'shading', label: 'Shading' }
]

/** Unified Three.js live controls panel: View (camera, cutaway, overlays, lens) and Shading (visual aids). */
export function ThreeJSPanel() {
  const [activeTab, setActiveTab] = useState<ThreeJSTab>('view')

  const cameraPosition = useCameraStore(s => s.cameraPosition)
  const cameraTarget = useCameraStore(s => s.cameraTarget)
  const setRotateViewAction = useCameraStore(s => s.setRotateViewAction)
  const targetBounds = useStore(s => s.targetBounds)
  const selectedNodeId = useStore(s => s.selectedNodeId)
  const triggerResetView = useRenderStore(s => s.triggerResetView)

  const distance = Math.hypot(
    cameraPosition[0] - cameraTarget[0],
    cameraPosition[1] - cameraTarget[1],
    cameraPosition[2] - cameraTarget[2]
  ).toFixed(2)

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', fontFamily: 'var(--font-ui)' }}>
      {/* Header with Settings shortcut */}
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
          Three.js
        </h3>
        <IconButton
          icon={Settings}
          label="Three.js settings"
          onTrigger={() => useLayoutStore.getState().openSettings('threejs')}
        />
      </div>

      {/* Sub-tabs */}
      <div
        role="tablist"
        aria-label="Three.js controls"
        style={{
          display: 'flex',
          backgroundColor: 'var(--bg-header)',
          borderBottom: '1px solid var(--ui-border)',
          padding: '0 8px',
          gap: '12px'
        }}
      >
        {TABS.map(tab => {
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              style={{
                background: 'transparent',
                border: 'none',
                borderBottom: isActive ? '2px solid var(--accent-active)' : '2px solid transparent',
                padding: '6px 4px',
                fontFamily: 'var(--font-ui)',
                fontSize: 'var(--text-xs)',
                fontWeight: isActive ? 'var(--font-weight-medium)' : 'var(--font-weight-regular)',
                color: isActive ? 'var(--text-strong)' : 'var(--text-secondary)',
                cursor: 'pointer'
              }}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* Body */}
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
        {activeTab === 'view' ? (
          <>
            <ControlGroup title="Views" icon={Compass}>
              <ActionGrid
                label="Cardinal views"
                items={CARDINAL_VIEWS.map(v => ({
                  id: v.id, label: v.label, title: v.title,
                  onTrigger: () => setRotateViewAction({ azimuth: v.azimuth, polar: v.polar })
                }))}
              />
              <ActionGrid
                columns={1}
                items={[
                  { id: 'reset', label: 'Reset view', icon: RotateCcw, onTrigger: () => triggerResetView() }
                ]}
              />
            </ControlGroup>

            <SettingsList specs={viewControlSpecs} />

            <ControlGroup title="Telemetry" icon={Activity} aside="Live">
              <Telemetry label="Position" value={`[${cameraPosition.join(', ')}]`} />
              <Telemetry label="Pivot" value={`[${cameraTarget.join(', ')}]`} />
              <Telemetry label="Distance" value={distance} unit="m" />
            </ControlGroup>

            {targetBounds && (
              <ControlGroup title="Target geometry" icon={Box} tone="selection">
                <Telemetry label="ID" value={selectedNodeId || 'Custom'} title={selectedNodeId || undefined} />
                <Telemetry label="Centroid" value={`[${targetBounds.center.map(n => n.toFixed(2)).join(', ')}]`} />
                <Telemetry label="Radius" value={targetBounds.radius.toFixed(3)} unit="m" />
              </ControlGroup>
            )}

            <ControlGroup title="Trackpad" icon={Laptop}>
              <div style={{ padding: '4px 0', fontSize: 'var(--text-xs)', lineHeight: 1.5, color: 'var(--text-secondary)' }}>
                Hold <kbd>Shift</kbd> or <kbd>Ctrl</kbd> + left-drag to <strong>pan</strong>. Plain left-drag <strong>rotates</strong>.
              </div>
            </ControlGroup>
          </>
        ) : (
          <SettingsList specs={lookSettings} />
        )}
      </div>
    </div>
  )
}
