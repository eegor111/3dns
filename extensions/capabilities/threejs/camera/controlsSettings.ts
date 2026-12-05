import { Keyboard, Laptop, Mouse, Move, RotateCcw } from 'lucide-react'
import type { SettingSpec } from '@core/types'
import { bind } from '@core/store'
import { useCameraStore, type CameraState } from './cameraStore'
import { KeyboardHint, MouseHint, TouchpadHint } from './ControlHints'

type ControlKey =
  | 'dollyToCursor'
  | 'smoothTime'
  | 'allowTilt'
  | 'mouseDragPreset'
  | 'invertOrbit'
  | 'invertPan'
  | 'invertZoom'
  | 'mouseOrbitSpeed'
  | 'mousePanSpeed'
  | 'mouseZoomSpeed'
  | 'touchpadScrollSpeed'
  | 'touchpadPinchSpeed'
  | 'scrollInput'
  | 'keyboardEnabled'
  | 'keyboardLayout'
  | 'keyboardOrbitSpeed'
  | 'keyboardPanSpeed'
  | 'keyboardZoomSpeed'

const CONTROL_DEFAULTS: Pick<CameraState, ControlKey> = {
  dollyToCursor: true,
  smoothTime: 0.25,
  allowTilt: true,
  mouseDragPreset: 'orbit-pan',
  invertOrbit: false,
  invertPan: false,
  invertZoom: false,
  mouseOrbitSpeed: 1.0,
  mousePanSpeed: 1.0,
  mouseZoomSpeed: 1.0,
  touchpadScrollSpeed: 1.0,
  touchpadPinchSpeed: 1.0,
  scrollInput: 'auto',
  keyboardEnabled: true,
  keyboardLayout: 'wasd-pan',
  keyboardOrbitSpeed: 1.0,
  keyboardPanSpeed: 1.0,
  keyboardZoomSpeed: 1.0
}

const keyboardOn = bind(useCameraStore, 'keyboardEnabled')

export const resetControls = () => {
  useCameraStore.setState(CONTROL_DEFAULTS)
}

/**
 * 3D viewport navigation & input controls shown in the Three.js panel's Controls tab.
 */
export const controlsSettings: SettingSpec[] = [
  {
    kind: 'group', id: 'general', title: 'General', icon: Move, collapsible: true, children: [
      {
        kind: 'choice', id: 'mouseDragPreset', label: 'Primary drag',
        description: 'Left / 1-finger drag; right / 2-finger does the other',
        options: [
          { value: 'orbit-pan', label: 'Orbit', title: 'Left / 1-finger drag orbits; right / middle / 2-finger pans' },
          { value: 'pan-orbit', label: 'Pan', title: 'Left / 1-finger drag pans; right / middle / 2-finger orbits' }
        ],
        bind: bind(useCameraStore, 'mouseDragPreset')
      },
      {
        kind: 'choice', id: 'scrollInput', label: 'Scroll input',
        description: 'Browsers don\'t say which device scrolled; Auto guesses, or pin it',
        options: [
          { value: 'auto', label: 'Auto', title: 'Guess mouse wheel vs touchpad from each scroll' },
          { value: 'mouse', label: 'Mouse', title: 'Scroll always zooms' },
          { value: 'touchpad', label: 'Touchpad', title: 'Two-finger scroll pans or orbits; pinch zooms' }
        ],
        bind: bind(useCameraStore, 'scrollInput')
      },
      {
        kind: 'toggle', id: 'dollyToCursor', label: 'Zoom towards cursor',
        description: 'Scroll and pinch zoom aim at the pointer',
        bind: bind(useCameraStore, 'dollyToCursor')
      },
      {
        kind: 'slider', id: 'smoothTime', label: 'Glide damping',
        min: 0.05, max: 0.6, step: 0.05, unit: 's', ends: ['Snappy', 'Cinematic'],
        bind: bind(useCameraStore, 'smoothTime')
      },
      {
        kind: 'toggle', id: 'allowTilt', label: 'Allow vertical tilt',
        description: 'Let the camera orbit above and below the horizon',
        bind: bind(useCameraStore, 'allowTilt')
      },
      {
        kind: 'toggle', id: 'invertOrbit', label: 'Invert orbit',
        bind: bind(useCameraStore, 'invertOrbit')
      },
      {
        kind: 'toggle', id: 'invertPan', label: 'Invert pan',
        bind: bind(useCameraStore, 'invertPan')
      },
      {
        kind: 'toggle', id: 'invertZoom', label: 'Invert zoom',
        bind: bind(useCameraStore, 'invertZoom')
      }
    ]
  },
  {
    kind: 'group', id: 'mouse', title: 'Mouse', icon: Mouse, collapsible: true, children: [
      {
        kind: 'slider', id: 'mouseOrbitSpeed', label: 'Orbit sensitivity',
        min: 0.2, max: 3, step: 0.1, unit: '×',
        bind: bind(useCameraStore, 'mouseOrbitSpeed')
      },
      {
        kind: 'slider', id: 'mousePanSpeed', label: 'Pan sensitivity',
        min: 0.2, max: 3, step: 0.1, unit: '×',
        bind: bind(useCameraStore, 'mousePanSpeed')
      },
      {
        kind: 'slider', id: 'mouseZoomSpeed', label: 'Zoom sensitivity',
        min: 0.2, max: 3, step: 0.1, unit: '×',
        bind: bind(useCameraStore, 'mouseZoomSpeed')
      },
      { kind: 'custom', id: 'mouseHint', component: MouseHint }
    ]
  },
  {
    kind: 'group', id: 'touchpad', title: 'Touchpad', icon: Laptop, collapsible: true, children: [
      {
        kind: 'slider', id: 'touchpadScrollSpeed', label: 'Two-finger sensitivity',
        min: 0.2, max: 3, step: 0.1, unit: '×',
        bind: bind(useCameraStore, 'touchpadScrollSpeed')
      },
      {
        kind: 'slider', id: 'touchpadPinchSpeed', label: 'Pinch zoom sensitivity',
        min: 0.2, max: 3, step: 0.1, unit: '×',
        bind: bind(useCameraStore, 'touchpadPinchSpeed')
      },
      { kind: 'custom', id: 'touchpadHint', component: TouchpadHint }
    ]
  },
  {
    kind: 'group', id: 'keyboard', title: 'Keyboard', icon: Keyboard, collapsible: true, children: [
      {
        kind: 'toggle', id: 'keyboardEnabled', label: 'Enable keyboard navigation',
        description: 'Move the camera with WASD, Arrow keys, and +/-',
        bind: keyboardOn
      },
      {
        kind: 'choice', id: 'keyboardLayout', label: 'Key mapping',
        options: [
          { value: 'wasd-pan', label: 'WASD Pan', title: 'WASD pans, Arrow keys orbit' },
          { value: 'wasd-orbit', label: 'WASD Orbit', title: 'WASD orbits, Arrow keys pan' }
        ],
        showIf: keyboardOn,
        bind: bind(useCameraStore, 'keyboardLayout')
      },
      {
        kind: 'slider', id: 'keyboardOrbitSpeed', label: 'Orbit sensitivity',
        min: 0.2, max: 3, step: 0.1, unit: '×',
        showIf: keyboardOn,
        bind: bind(useCameraStore, 'keyboardOrbitSpeed')
      },
      {
        kind: 'slider', id: 'keyboardPanSpeed', label: 'Pan sensitivity',
        min: 0.2, max: 3, step: 0.1, unit: '×',
        showIf: keyboardOn,
        bind: bind(useCameraStore, 'keyboardPanSpeed')
      },
      {
        kind: 'slider', id: 'keyboardZoomSpeed', label: 'Zoom sensitivity',
        min: 0.2, max: 3, step: 0.1, unit: '×',
        showIf: keyboardOn,
        bind: bind(useCameraStore, 'keyboardZoomSpeed')
      },
      { kind: 'custom', id: 'keyboardHint', showIf: keyboardOn, component: KeyboardHint }
    ]
  },
  {
    kind: 'action', id: 'resetControls', label: 'Reset controls', icon: RotateCcw, run: resetControls
  }
]
