import { Activity, Box, Compass, Laptop, RotateCcw, Settings } from 'lucide-react'
import { ActionButton, ActionGrid, ControlGroup, Telemetry } from '../../components/controls'
import { useStore } from '../../store/useStore'
import { useLayoutStore } from '../../store/layoutStore'
import { useCameraStore } from './cameraStore'

const CARDINAL_VIEWS = [
  { id: 'anterior', label: 'Anterior', title: 'Front view', azimuth: 0, polar: Math.PI / 2 },
  { id: 'posterior', label: 'Posterior', title: 'Back view', azimuth: Math.PI, polar: Math.PI / 2 },
  { id: 'left', label: 'Left', title: 'Left lateral view', azimuth: -Math.PI / 2, polar: Math.PI / 2 },
  { id: 'right', label: 'Right', title: 'Right lateral view', azimuth: Math.PI / 2, polar: Math.PI / 2 },
  { id: 'superior', label: 'Superior', title: 'Top (cranial) view', azimuth: 0, polar: 0.05 },
  { id: 'inferior', label: 'Inferior', title: 'Bottom (caudal) view', azimuth: 0, polar: Math.PI - 0.05 }
]

const FRAMING_PRESETS: { id: string; label: string; icon?: typeof RotateCcw; center: [number, number, number]; radius: number }[] = [
  { id: 'reset', label: 'Reset center', icon: RotateCcw, center: [0, 1.0, 0], radius: 1.0 },
  { id: 'head', label: 'Head / Brain', center: [0, 1.6, 0], radius: 0.3 },
  { id: 'torso', label: 'Torso / Organs', center: [0, 1.1, 0], radius: 0.5 },
  { id: 'lower', label: 'Lower body', center: [0, 0.5, 0], radius: 0.6 }
]

/** Live camera tools. Camera preferences live in Settings > Camera. */
export function CameraPanel() {
  const cameraPosition = useCameraStore(s => s.cameraPosition)
  const cameraTarget = useCameraStore(s => s.cameraTarget)
  const setRotateViewAction = useCameraStore(s => s.setRotateViewAction)
  const targetBounds = useStore(s => s.targetBounds)
  const selectedNodeId = useStore(s => s.selectedNodeId)
  const setTargetBounds = useStore(s => s.setTargetBounds)

  const distance = Math.hypot(
    cameraPosition[0] - cameraTarget[0],
    cameraPosition[1] - cameraTarget[1],
    cameraPosition[2] - cameraTarget[2]
  ).toFixed(2)

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '6px 8px', backgroundColor: 'var(--bg-header)', borderBottom: '1px solid var(--ui-border)' }}>
        <h3 style={{ margin: 0, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--text-secondary)' }}>
          Camera
        </h3>
      </div>

      <div style={{ padding: '12px 12px 16px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: '20px' }}>
        <ControlGroup title="Telemetry" icon={Activity} aside="Live">
          <Telemetry label="Position" value={`[${cameraPosition.join(', ')}]`} />
          <Telemetry label="Pivot" value={`[${cameraTarget.join(', ')}]`} />
          <Telemetry label="Distance" value={distance} unit="m" />
        </ControlGroup>

        {targetBounds && (
          <ControlGroup title="Target geometry" icon={Box}>
            <Telemetry label="ID" value={selectedNodeId || 'Custom'} title={selectedNodeId || undefined} />
            <Telemetry label="Centroid" value={`[${targetBounds.center.map(n => n.toFixed(2)).join(', ')}]`} />
            <Telemetry label="Radius" value={targetBounds.radius.toFixed(3)} unit="m" />
          </ControlGroup>
        )}

        <ControlGroup title="Views" icon={Compass}>
          <ActionGrid
            label="Cardinal views"
            items={CARDINAL_VIEWS.map(v => ({
              id: v.id, label: v.label, title: v.title,
              onTrigger: () => setRotateViewAction({ azimuth: v.azimuth, polar: v.polar })
            }))}
          />
          <ActionGrid
            label="Framing"
            items={FRAMING_PRESETS.map(p => ({
              id: p.id, label: p.label, icon: p.icon,
              onTrigger: () => setTargetBounds({ center: p.center, radius: p.radius })
            }))}
          />
        </ControlGroup>

        <ControlGroup title="Trackpad" icon={Laptop}>
          <div style={{ padding: '4px 0', fontSize: '12px', lineHeight: 1.5, color: 'var(--text-secondary)' }}>
            Hold <kbd>Shift</kbd> or <kbd>Ctrl</kbd> + left-drag to <strong>rotate</strong>. Plain left-drag <strong>pans</strong>.
          </div>
        </ControlGroup>

        <div>
          <ActionButton label="Camera settings" icon={Settings} title="Lens, motion and overlays" onTrigger={() => useLayoutStore.getState().openSettings('camera')} />
        </div>
      </div>
    </div>
  )
}
