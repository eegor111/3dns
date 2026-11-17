import { Palette, PanelsTopLeft, Box, Layers, Scissors, Bug, Terminal } from 'lucide-react'
import type { ExtensionSettingsSection } from '../../types/engine'
import type { Binding, SettingSpec } from '../../types/settings'
import { bind } from '../../store/bind'
import { useStore } from '../../store/useStore'
import type { ChunkMode, ColorMode } from '../../store/useStore'
import { useLayoutStore } from '../../store/layoutStore'
import { hierarchyData, isSystemVisible } from '../../store/entityRegistry'
import { useThemeStore } from '../../theme/themeStore'
import { useRenderStore } from '../../store/renderStore'

/**
 * Settings tabs owned by the core (app-wide preferences), shown above the extension tabs.
 * They use the same spec format as extension settings.
 */

const themeOptions = Object.values(useThemeStore.getState().themes).map(t => ({ value: t.id, label: t.name }))

const appearance: ExtensionSettingsSection = {
  id: 'core.appearance',
  label: 'Appearance',
  icon: Palette,
  settings: [
    {
      kind: 'choice',
      id: 'theme',
      label: 'Theme',
      options: themeOptions,
      layout: 'dropdown',
      bind: bind(useThemeStore, 'activeThemeId', (id) => useThemeStore.getState().setTheme(id))
    }
  ]
}

const layout: ExtensionSettingsSection = {
  id: 'core.layout',
  label: 'Layout',
  icon: PanelsTopLeft,
  settings: [
    {
      kind: 'group', id: 'panels', title: 'Panels', children: [
        { kind: 'toggle', id: 'leftSidebar', label: 'Left sidebar', bind: bind(useLayoutStore, 'showLeftSidebar') },
        { kind: 'toggle', id: 'rightSidebar', label: 'Right sidebar', bind: bind(useLayoutStore, 'showRightSidebar') },
        { kind: 'toggle', id: 'bottomPanel', label: 'Bottom panel', bind: bind(useLayoutStore, 'showBottomPanel') },
        { kind: 'toggle', id: 'statusBar', label: 'Status bar', bind: bind(useLayoutStore, 'showStatusBar') }
      ]
    },
    {
      kind: 'group', id: 'activityBars', title: 'Activity bars', children: [
        { kind: 'toggle', id: 'leftActivityBar', label: 'Left activity bar', bind: bind(useLayoutStore, 'showLeftActivityBar') },
        { kind: 'toggle', id: 'rightActivityBar', label: 'Right activity bar', bind: bind(useLayoutStore, 'showRightActivityBar') }
      ]
    }
  ]
}

/** One toggle per top-level dataset: whether it loads at startup */
const datasetToggles: SettingSpec[] = hierarchyData.children.map((sys: { id: string; name: string }) => {
  const binding: Binding<boolean> = {
    useValue: () => useStore(s => isSystemVisible(s.visibleSystems, sys)),
    get: () => isSystemVisible(useStore.getState().visibleSystems, sys),
    set: (value) => useStore.getState().toggleSystem(sys.id, value)
  }
  return { kind: 'toggle', id: sys.id, label: sys.name.replace(/^\d+:\s*/, ''), bind: binding }
})

const model: ExtensionSettingsSection = {
  id: 'core.model',
  label: 'Model',
  icon: Box,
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
        }
      ]
    },
    {
      kind: 'group', id: 'startup', title: 'Load on startup', aside: 'Off saves resources', children: datasetToggles
    }
  ]
}

const auditMeshes = () => {
  // Exposed by the entity renderer; prints a full table to the browser console
  const audit = (window as unknown as { __inspectMeshes?: () => { total: number; mapped: number; unmapped: number; visibleCount: number } }).__inspectMeshes
  if (!audit) return
  const r = audit()
  alert(`Mesh audit\nTotal: ${r.total}\nMapped: ${r.mapped}\nUnmapped (phantom): ${r.unmapped}\nVisible: ${r.visibleCount}\n\nFull table in the browser console (F12).`)
}

const rendering: ExtensionSettingsSection = {
  id: 'core.rendering',
  label: 'Rendering',
  icon: Layers,
  settings: [
    {
      kind: 'choice',
      id: 'meshSide',
      label: 'Mesh faces',
      options: [
        { value: 'front', label: 'Front only', title: 'Cull inner walls; open sheets and tubes can show holes' },
        { value: 'double', label: 'Both sides', title: 'Render inner walls too; costs more' }
      ],
      bind: bind(useRenderStore, 'meshSide')
    },
    {
      kind: 'group', id: 'cutaway', title: 'View cutaway', icon: Scissors, children: [
        { kind: 'toggle', id: 'cutawayEnabled', label: 'Cutaway', description: 'While something is selected, cut away what blocks the view of it', bind: bind(useRenderStore, 'cutawayEnabled') },
        { kind: 'slider', id: 'cutawayGhostOpacity', label: 'X-ray opacity', min: 0, max: 1, step: 0.05, showIf: bind(useRenderStore, 'cutawayEnabled'), bind: bind(useRenderStore, 'cutawayGhostOpacity') },
        { kind: 'slider', id: 'cutawayGhostFullAt', label: 'X-ray fully visible from', description: 'Camera distance, as a multiple of the distance that frames the selection', min: 0, max: 6, step: 0.1, unit: '×', showIf: bind(useRenderStore, 'cutawayEnabled'), bind: bind(useRenderStore, 'cutawayGhostFullAt') },
        { kind: 'slider', id: 'cutawayGhostGoneAt', label: 'X-ray gone at', description: 'Closer than this, what blocks the selection disappears completely', min: 0, max: 6, step: 0.1, unit: '×', showIf: bind(useRenderStore, 'cutawayEnabled'), bind: bind(useRenderStore, 'cutawayGhostGoneAt') }
      ]
    },
    {
      kind: 'group', id: 'diagnostics', title: 'Mesh diagnostics', icon: Bug, aside: 'Resets on reload', children: [
        { kind: 'toggle', id: 'wireframeMode', label: 'Wireframes', description: 'Show polygon edges', bind: bind(useRenderStore, 'wireframeMode') },
        { kind: 'toggle', id: 'pointsMode', label: 'Vertices', description: 'Show every vertex as a point', bind: bind(useRenderStore, 'pointsMode') },
        { kind: 'toggle', id: 'filterUnmapped', label: 'Hide phantom meshes', description: 'Meshes with no matching entity in the hierarchy', bind: bind(useRenderStore, 'filterUnmapped') },
        { kind: 'toggle', id: 'highlightUnmapped', label: 'Highlight phantom meshes', description: 'Force them visible as a neon wireframe', bind: bind(useRenderStore, 'highlightUnmapped') },
        { kind: 'action', id: 'audit', label: 'Audit scene meshes', icon: Terminal, run: auditMeshes }
      ]
    }
  ]
}

export const coreSettingsSections: ExtensionSettingsSection[] = [appearance, layout, model, rendering]
