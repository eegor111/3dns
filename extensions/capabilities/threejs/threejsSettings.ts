import { Box, Move, Layers, Bug, Terminal } from 'lucide-react'
import type { ExtensionSettingsSection } from '@core/types'
import { bind, read } from '@core/store'
import { useRenderStore } from './renderStore'
import { useCameraStore } from './camera/cameraStore'
import { auditMeshes } from './meshAudit'

const runAudit = () => {
  const r = auditMeshes()
  useRenderStore.getState().setLastAudit(
    `${r.total} meshes in ${r.files} files: ${r.mapped} mapped, ${r.unmapped} phantom, ${r.visible} visible (table in console, F12)`
  )
}

/**
 * Three.js settings shown in Settings > Three.js.
 * Holds preferences and technical options that do not need a live view of the canvas.
 * Live visual controls (views, cutaway, overlays, lens, shading) live in the Three.js panel.
 */
export const threejsSettings: ExtensionSettingsSection = {
  id: 'threejs',
  label: 'Three.js',
  icon: Box,
  priority: -10,
  settings: [
    {
      kind: 'group', id: 'motion', title: 'Camera motion', icon: Move, children: [
        { kind: 'toggle', id: 'dollyToCursor', label: 'Zoom towards cursor', description: 'Scroll zoom aims at the mouse pointer', bind: bind(useCameraStore, 'dollyToCursor') },
        { kind: 'slider', id: 'smoothTime', label: 'Glide damping', min: 0.05, max: 0.6, step: 0.05, unit: 's', ends: ['Snappy', 'Cinematic'], bind: bind(useCameraStore, 'smoothTime') }
      ]
    },
    {
      kind: 'group', id: 'rendering', title: 'Rendering quality', icon: Layers, children: [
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
          kind: 'choice',
          id: 'postMultisampling',
          label: 'Post anti-aliasing',
          description: 'Used while contours or ambient occlusion are on; replaces the canvas\' own anti-aliasing',
          options: [
            { value: 0, label: 'Off' },
            { value: 2, label: '2×' },
            { value: 4, label: '4×' },
            { value: 8, label: '8×' }
          ],
          layout: 'segmented',
          bind: bind(useRenderStore, 'postMultisampling')
        }
      ]
    },
    {
      kind: 'group', id: 'diagnostics', title: 'Mesh diagnostics', icon: Bug, aside: 'Resets on reload', children: [
        { kind: 'toggle', id: 'wireframeMode', label: 'Wireframes', description: 'Show polygon edges', bind: bind(useRenderStore, 'wireframeMode') },
        { kind: 'toggle', id: 'pointsMode', label: 'Vertices', description: 'Show every vertex as a point', bind: bind(useRenderStore, 'pointsMode') },
        { kind: 'toggle', id: 'filterUnmapped', label: 'Hide phantom meshes', description: 'Meshes with no matching entity in the hierarchy', bind: bind(useRenderStore, 'filterUnmapped') },
        { kind: 'toggle', id: 'highlightUnmapped', label: 'Highlight phantom meshes', description: 'Force them visible as a neon wireframe', bind: bind(useRenderStore, 'highlightUnmapped') },
        { kind: 'action', id: 'audit', label: 'Audit scene meshes', icon: Terminal, run: runAudit },
        {
          kind: 'telemetry', id: 'auditResult', label: 'Last audit',
          source: read(useRenderStore, s => s.lastAudit),
          showIf: read(useRenderStore, s => s.lastAudit !== null)
        }
      ]
    }
  ]
}
