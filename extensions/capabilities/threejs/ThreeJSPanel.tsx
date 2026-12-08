import { Camera, Eye, Scissors } from 'lucide-react'
import type { SettingSpec } from '@core/types'
import type { TabItem } from '@core/ui'
import { PanelShell, SettingsList, Tabs } from '@core/ui'
import { bind, read, usePersistedState } from '@core/store'
import { useCameraStore } from './camera/cameraStore'
import { controlsSettings } from './camera/controlsSettings'
import { useRenderStore } from './renderStore'
import { lookSettings } from './look/lookSettings'

type ThreeJSTab = 'view' | 'controls' | 'shading'

const setFov = (fov: number) => useCameraStore.getState().setFov(fov)

/**
 * Group captions show estimated GPU cost (same scale as the Shading tab, see look/lookSettings.ts):
 *  - Camera, Free: lens math only, nothing extra drawn
 *  - Cutaway, Free: plane clipping is per-pixel shader math
 *    - X-ray ghosts, Low: redraw each cut mesh once more, translucent
 *  - Overlays, Low: a few small extra draw calls (grid, gizmo, helpers)
 */
const viewControlSpecs: SettingSpec[] = [
  {
    kind: 'group', id: 'camera', title: 'Camera', icon: Camera, aside: 'Free', collapsible: true, children: [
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
    kind: 'group', id: 'cutaway', title: 'View cutaway', icon: Scissors, aside: 'Free', collapsible: true, children: [
      { kind: 'toggle', id: 'cutawayEnabled', label: 'Cutaway', description: 'Clear what blocks the view of the selection (or of the orbit pivot)', bind: bind(useRenderStore, 'cutawayEnabled') },
      {
        kind: 'choice', id: 'cutawayAnchor', label: 'Plane through',
        description: 'Where the cut plane sits',
        options: [
          { value: 'selection', label: 'Selection', title: 'Through the selected object; the orbit pivot when nothing is selected' },
          { value: 'pivot', label: 'Orbit pivot', title: 'Through the point the camera orbits, so panning moves the cut' }
        ],
        showIf: bind(useRenderStore, 'cutawayEnabled'),
        bind: bind(useRenderStore, 'cutawayAnchor')
      },
      {
        kind: 'toggle', id: 'cutawayAlwaysOn', label: 'Keep on without a selection',
        description: 'Cut even when nothing is selected; the plane then sits at the orbit pivot',
        showIf: bind(useRenderStore, 'cutawayEnabled'),
        bind: bind(useRenderStore, 'cutawayAlwaysOn')
      },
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
        kind: 'toggle', id: 'cutawaySightExact', label: 'Exact line of sight', aside: 'Low',
        description: 'Test actual mesh geometry so nothing covers the selection; turn off for a faster bounding-sphere check on slower laptops',
        showIf: read(useRenderStore, s => s.cutawayEnabled && s.cutawayMode === 'hide-sight'),
        bind: bind(useRenderStore, 'cutawaySightExact')
      },
      {
        kind: 'toggle', id: 'cutawayGhostEnabled', label: 'X-ray ghosts', aside: 'Low',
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
    kind: 'group', id: 'overlays', title: 'Viewport overlays', icon: Eye, aside: 'Low', collapsible: true, children: [
      { kind: 'toggle', id: 'chamber', label: 'Laser chamber', description: 'Floor grid at 0 m and ceiling at 2.1 m', bind: bind(useCameraStore, 'showVaporwaveChamber') },
      { kind: 'toggle', id: 'selectionBounds', label: 'Selection bounds', description: 'Bounding box, sphere and centroid of the selection', bind: bind(useCameraStore, 'showSelectionBounds') },
      { kind: 'toggle', id: 'cutawayHelper', label: 'Cutaway plane', description: 'Show the active cut plane, its anchor and offset from the pivot', bind: bind(useCameraStore, 'showCutawayHelper') },
      { kind: 'toggle', id: 'targetReticle', label: 'Orbit pivot reticle', description: 'Ring marking the point the camera orbits', bind: bind(useCameraStore, 'showTargetReticle') },
      { kind: 'toggle', id: 'gizmo', label: 'Orientation gizmo', description: 'Axes in the corner of the viewport', bind: bind(useCameraStore, 'showGizmo') },
      { kind: 'toggle', id: 'navCluster', label: 'Navigation cluster', description: 'On-canvas orbit, pan and zoom buttons', bind: bind(useRenderStore, 'showNavCluster') },
      { kind: 'toggle', id: 'axes', label: 'World origin axes', bind: bind(useCameraStore, 'showAxes') },
      { kind: 'toggle', id: 'grid', label: 'Ground grid', bind: bind(useCameraStore, 'showGrid') }
    ]
  }
]

const TABS: TabItem<ThreeJSTab>[] = [
  { id: 'view', label: 'View' },
  { id: 'controls', label: 'Controls' },
  { id: 'shading', label: 'Shading' }
]

/** Unified Three.js live controls panel: View, Controls (mouse/touchpad/keyboard), and Shading. */
export function ThreeJSPanel() {
  const [activeTab, setActiveTab] = usePersistedState<ThreeJSTab>('threejs:panelTab', 'view')

  return (
    <PanelShell
      title="Three.js"
      settingsId="threejs"
      toolbar={
        <Tabs
          label="Three.js controls"
          tabs={TABS}
          value={activeTab}
          onChange={setActiveTab}
          aside={activeTab === 'shading' || activeTab === 'view'
            ? <span title={`Estimated GPU cost for each ${activeTab} section (Free, Low, Medium, High)`}>GPU cost</span>
            : undefined}
        />
      }
    >
      {activeTab === 'view' && <SettingsList specs={viewControlSpecs} scope="threejs.view" />}
      {activeTab === 'controls' && <SettingsList specs={controlsSettings} scope="threejs.controls" />}
      {activeTab === 'shading' && <SettingsList specs={lookSettings} scope="threejs.shading" />}
    </PanelShell>
  )
}
