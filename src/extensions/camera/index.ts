import { Camera } from 'lucide-react'
import type { ExtensionManifest } from '../../types/engine'
import { CameraPanel } from './CameraPanel'
import { cameraSettings } from './cameraSettings'
import { CameraScene } from './CameraScene'

export const CameraExtension: ExtensionManifest = {
  id: 'camera',
  name: 'Camera & Viewport',
  description: 'Camera controls, perspective presets, orientation gizmo, and live metadata telemetry.',
  icon: Camera,
  sidebarPanels: [
    {
      id: 'camera',
      icon: Camera,
      label: 'Camera',
      component: CameraPanel,
      defaultPosition: 'right',
      order: 10
    }
  ],
  sceneComponent: CameraScene,
  settingsSection: cameraSettings
}
