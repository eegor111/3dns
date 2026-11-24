import { Layers, Scissors, Bug, Terminal } from 'lucide-react'
import type { ExtensionSettingsSection } from '@core/types'
import { bind } from '@core/store'
import { useRenderStore } from './renderStore'

const auditMeshes = () => {
  // Exposed by the entity renderer; prints a full table to the browser console
  const audit = (window as unknown as { __inspectMeshes?: () => { total: number; mapped: number; unmapped: number; visibleCount: number } }).__inspectMeshes
  if (!audit) return
  const r = audit()
  alert(`Mesh audit\nTotal: ${r.total}\nMapped: ${r.mapped}\nUnmapped (phantom): ${r.unmapped}\nVisible: ${r.visibleCount}\n\nFull table in the browser console (F12).`)
}

export const renderSettings: ExtensionSettingsSection = {
  id: 'viewer-3d.rendering',
  label: 'Rendering',
  icon: Layers,
  priority: -10,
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
