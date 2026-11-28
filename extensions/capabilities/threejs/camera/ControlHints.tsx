import { Note } from '@core/ui'
import { useCameraStore } from './cameraStore'

export function MouseHint() {
  const preset = useCameraStore(s => s.mouseDragPreset)
  const left = preset === 'pan-orbit' ? 'pans' : 'orbits'
  const right = preset === 'pan-orbit' ? 'orbits' : 'pans'

  return (
    <Note>
      Left-drag <strong>{left}</strong> · Right-drag or middle-drag <strong>{right}</strong> · Wheel <strong>dollies</strong> · Double-click empty space to re-center.
    </Note>
  )
}

export function TouchpadHint() {
  const preset = useCameraStore(s => s.mouseDragPreset)
  const leftVerb = preset === 'pan-orbit' ? 'pans' : 'orbits'
  const twoFingerVerb = preset === 'pan-orbit' ? 'orbits' : 'pans'
  const modVerb = preset === 'pan-orbit' ? 'orbit' : 'pan'

  return (
    <Note>
      Two-finger swipe <strong>{twoFingerVerb}</strong> · Pinch <strong>dollies</strong> · Left-drag <strong>{leftVerb}</strong> · Hold <kbd>Shift</kbd> or <kbd>Ctrl</kbd> + left-drag to <strong>{modVerb}</strong>.
    </Note>
  )
}

export function KeyboardHint() {
  const layout = useCameraStore(s => s.keyboardLayout)
  const wasdVerb = layout === 'wasd-orbit' ? 'orbits' : 'pans'
  const arrowVerb = layout === 'wasd-orbit' ? 'pan' : 'orbit'

  return (
    <Note>
      <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> <strong>{wasdVerb}</strong> · <kbd>Arrow</kbd> keys <strong>{arrowVerb}</strong> · <kbd>+</kbd> / <kbd>-</kbd> <strong>dollies</strong> · Hold <kbd>Shift</kbd> for slower precision movement.
    </Note>
  )
}
