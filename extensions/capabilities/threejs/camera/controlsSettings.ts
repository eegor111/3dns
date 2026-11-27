import { Keyboard, Laptop, Mouse, Move, RotateCcw } from 'lucide-react'
import type { SettingSpec } from '@core/types'
import { bind } from '@core/store'
import { useCameraStore, type CameraState } from './cameraStore'
import { KeyboardHint, MouseHint, TouchpadHint } from './ControlHints'

type ControlKey = 'dollyToCursor' | 'smoothTime' | 'allowTilt'

const CONTROL_DEFAULTS: Pick<CameraState, ControlKey> = {
  dollyToCursor: true,
  smoothTime: 0.25,
  allowTilt: true
}

export const resetControls = () => {
  useCameraStore.setState(CONTROL_DEFAULTS)
}

/**
 * 3D viewport navigation & input controls shown in the Three.js panel's Controls tab.
 */
export const controlsSettings: SettingSpec[] = [
  {
    kind: 'group', id: 'general', title: 'General', icon: Move, children: [
      {
        kind: 'toggle', id: 'dollyToCursor', label: 'Zoom towards cursor',
        description: 'Scroll zoom aims at the mouse pointer',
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
      }
    ]
  },
  {
    kind: 'group', id: 'mouse', title: 'Mouse', icon: Mouse, children: [
      { kind: 'custom', id: 'mouseHint', component: MouseHint }
    ]
  },
  {
    kind: 'group', id: 'touchpad', title: 'Touchpad', icon: Laptop, children: [
      { kind: 'custom', id: 'touchpadHint', component: TouchpadHint }
    ]
  },
  {
    kind: 'group', id: 'keyboard', title: 'Keyboard', icon: Keyboard, children: [
      { kind: 'custom', id: 'keyboardHint', component: KeyboardHint }
    ]
  },
  {
    kind: 'action', id: 'resetControls', label: 'Reset controls', icon: RotateCcw, run: resetControls
  }
]
