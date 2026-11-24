import { Box, Camera, Contrast } from 'lucide-react'
import type { ExtensionManifest } from '@core/types'
import { Viewport3D } from './Viewport3D'
import { CameraPanel } from './camera/CameraPanel'
import { cameraSettings } from './camera/cameraSettings'
import { LookPanel } from './look/LookPanel'
import { renderSettings } from './renderSettings'

/**
 * 3D Viewport capability extension.
 * Owns the Three.js WebGL canvas, camera controls/overlays, visual look aids,
 * mesh cutaway/diagnostics, and hosts any active extensions' 3D `sceneComponent`s.
 */
export const Viewer3DExtension: ExtensionManifest = {
  id: 'viewer-3d',
  name: '3D Viewport',
  description: 'Interactive 3D WebGL viewport with camera controls, visual look aids, cutaway, and 3D scene overlays.',
  icon: Box,
  category: 'visualization',
  canvases: [
    {
      id: 'anatomy-3d',
      label: '3D Anatomy',
      subtitle: 'Three.js R3F Engine',
      icon: Box,
      order: 0,
      keepMounted: true,
      component: Viewport3D
    }
  ],
  sidebarPanels: [
    {
      id: 'camera',
      icon: Camera,
      label: 'Camera',
      component: CameraPanel,
      defaultPosition: 'right',
      order: 10
    },
    {
      id: 'look',
      icon: Contrast,
      label: 'Look',
      component: LookPanel,
      defaultPosition: 'right',
      order: 30
    }
  ],
  settingsSections: [renderSettings, cameraSettings]
}

export default Viewer3DExtension
