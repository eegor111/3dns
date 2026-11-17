import { Contrast } from 'lucide-react'
import type { ExtensionManifest } from '../../types/engine'
import { LookPanel } from './LookPanel'

/**
 * Look playground: controls for the visual aids (highlight fill, contour lines, focus+context,
 * rim shading, matcap, depth fade, ambient occlusion). The effects themselves live in core
 * (components/look, driven by the render store); this extension only contributes the panel.
 */
export const LookExtension: ExtensionManifest = {
  id: 'look',
  name: 'Look',
  description: 'Visual aids for reading dense anatomy: contour lines, focus + context, rim shading, depth cue, AO.',
  icon: Contrast,
  category: 'visualization',
  sidebarPanels: [
    {
      id: 'look',
      icon: Contrast,
      label: 'Look',
      component: LookPanel,
      defaultPosition: 'right',
      order: 30
    }
  ]
}
