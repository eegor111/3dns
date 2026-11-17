import { Camera, Move, Orbit, Aperture, Eye } from 'lucide-react'
import type { ExtensionSettingsSection } from '../../types/engine'
import { bind } from '../../store/bind'
import { useCameraStore } from './cameraStore'
import { useStore } from '../../store/useStore'

const setFov = (fov: number) => useCameraStore.getState().setFov(fov)

/** Camera preferences shown in Settings > Camera. Live camera tools stay in the Camera panel. */
export const cameraSettings: ExtensionSettingsSection = {
  id: 'camera',
  label: 'Camera',
  icon: Camera,
  settings: [
    {
      kind: 'group', id: 'motion', title: 'Motion', icon: Move, children: [
        { kind: 'toggle', id: 'dollyToCursor', label: 'Zoom towards cursor', description: 'Scroll zoom aims at the mouse pointer', bind: bind(useCameraStore, 'dollyToCursor') },
        { kind: 'slider', id: 'smoothTime', label: 'Glide damping', min: 0.05, max: 0.6, step: 0.05, unit: 's', ends: ['Snappy', 'Cinematic'], bind: bind(useCameraStore, 'smoothTime') }
      ]
    },
    {
      kind: 'group', id: 'turntable', title: 'Turntable', icon: Orbit, children: [
        { kind: 'toggle', id: 'autoRotate', label: 'Auto-rotate', description: 'Slowly revolves the view around the pivot', bind: bind(useCameraStore, 'autoRotate') },
        { kind: 'slider', id: 'autoRotateSpeed', label: 'Rotation speed', min: 0.2, max: 4, step: 0.1, unit: '×', showIf: bind(useCameraStore, 'autoRotate'), bind: bind(useCameraStore, 'autoRotateSpeed') }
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
      kind: 'group', id: 'overlays', title: 'Viewport overlays', icon: Eye, children: [
        { kind: 'toggle', id: 'chamber', label: 'Laser chamber', description: 'Floor grid at 0 m and ceiling at 2.1 m', bind: bind(useCameraStore, 'showVaporwaveChamber') },
        { kind: 'toggle', id: 'selectionBounds', label: 'Selection bounds', description: 'Bounding box, sphere and centroid of the selection', bind: bind(useCameraStore, 'showSelectionBounds') },
        { kind: 'toggle', id: 'targetReticle', label: 'Orbit pivot reticle', description: 'Ring marking the point the camera orbits', bind: bind(useCameraStore, 'showTargetReticle') },
        { kind: 'toggle', id: 'gizmo', label: 'Orientation gizmo', description: 'Axes in the corner of the viewport', bind: bind(useCameraStore, 'showGizmo') },
        { kind: 'toggle', id: 'navCluster', label: 'Navigation cluster', description: 'Blender-style on-canvas controls next to the gizmo', bind: bind(useStore, 'showNavCluster') },
        { kind: 'toggle', id: 'axes', label: 'World origin axes', bind: bind(useCameraStore, 'showAxes') },
        { kind: 'toggle', id: 'grid', label: 'Ground grid', bind: bind(useCameraStore, 'showGrid') }
      ]
    }
  ]
}
