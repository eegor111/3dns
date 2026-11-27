import { Box } from 'lucide-react'
import type { ExtensionManifest } from '@core/types'
import { Viewport3D } from './Viewport3D'
import { ThreeJSPanel } from './ThreeJSPanel'
import { threejsSettings } from './threejsSettings'

/**
 * Three.js / React Three Fiber 3D canvas capability extension.
 * Owns the Three.js WebGL canvas, camera controls/overlays, cutaway, shading aids,
 * mesh diagnostics, and hosts any active extensions' 3D `sceneComponent`s.
 */
export const ThreeJSExtension: ExtensionManifest = {
  id: 'threejs',
  name: 'Three.js',
  description: 'Interactive 3D WebGL canvas powered by Three.js and React Three Fiber, with camera, cutaway, overlays, and shading controls.',
  icon: Box,
  category: 'visualization',
  canvases: [
    {
      id: 'threejs',
      label: 'Three.js',
      subtitle: 'React Three Fiber',
      icon: Box,
      order: 0,
      keepMounted: true,
      component: Viewport3D
    }
  ],
  sidebarPanels: [
    {
      id: 'threejs',
      icon: Box,
      label: 'Three.js',
      component: ThreeJSPanel,
      defaultPosition: 'right',
      order: 10
    }
  ],
  settingsSection: threejsSettings
}

export default ThreeJSExtension
