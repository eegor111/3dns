import { Note } from '@core/ui'

export function MouseHint() {
  return (
    <Note>
      Left-drag <strong>orbits</strong> · Right-drag or middle-drag <strong>pans</strong> · Scroll wheel <strong>zooms</strong> · Double-click empty space to re-center.
    </Note>
  )
}

export function TouchpadHint() {
  return (
    <Note>
      Two-finger scroll <strong>pans</strong> · Pinch <strong>zooms</strong> · Plain left-drag <strong>orbits</strong> · Hold <kbd>Shift</kbd> or <kbd>Ctrl</kbd> + left-drag to <strong>pan</strong>.
    </Note>
  )
}

export function KeyboardHint() {
  return (
    <Note>
      <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> <strong>pans</strong> · <kbd>Arrow</kbd> keys <strong>orbit</strong> · <kbd>+</kbd> / <kbd>-</kbd> <strong>zooms</strong> · Hold <kbd>Shift</kbd> for slower precision movement.
    </Note>
  )
}
