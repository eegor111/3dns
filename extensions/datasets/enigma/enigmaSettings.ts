import { Spline, Waypoints, Zap } from 'lucide-react'
import type { ExtensionSettingsSection } from '@core/types'
import { bind } from '@core/store'
import { useEnigmaStore, type CurveMode, type StreamerDirection } from './enigmaStore'

/**
 * ENIGMA settings shown in Settings > ENIGMA.
 * Exploration and live cutoff/overlay switches live in the ENIGMA panel.
 */
export const enigmaSettings: ExtensionSettingsSection = {
  id: 'enigma',
  label: 'ENIGMA',
  icon: Waypoints,
  settings: [
    {
      kind: 'group', id: 'geometry', title: '3D geometry', icon: Spline, children: [
        {
          kind: 'choice',
          id: 'curveMode',
          label: 'Pathway routing',
          options: [
            { value: 'anatomical_spline', label: 'Anatomical curves', title: 'Bend tracts along white-matter corridors' },
            { value: 'straight', label: 'Straight lines', title: 'Direct lines between regions' }
          ],
          bind: bind(useEnigmaStore, 'curveMode', (v: CurveMode) => useEnigmaStore.getState().setCurveMode(v))
        },
        {
          kind: 'slider',
          id: 'nodeScale',
          label: 'Region node size',
          min: 0.05,
          max: 1.5,
          step: 0.05,
          unit: '×',
          bind: bind(useEnigmaStore, 'nodeScale', (v) => useEnigmaStore.getState().setNodeScale(v))
        }
      ]
    },
    {
      kind: 'group', id: 'pulses', title: 'Signal pulses', icon: Zap, children: [
        {
          kind: 'choice',
          id: 'streamerDirection',
          label: 'Pulse direction',
          options: [
            { value: 'efferent', label: 'Efferent', title: 'Signals travel outward along the tract' },
            { value: 'afferent', label: 'Afferent', title: 'Signals travel inward along the tract' },
            { value: 'bidirectional', label: 'Both', title: 'Signals travel both ways' }
          ],
          bind: bind(useEnigmaStore, 'streamerDirection', (v: StreamerDirection) => useEnigmaStore.getState().setStreamerDirection(v))
        },
        {
          kind: 'slider',
          id: 'streamerSpeed',
          label: 'Pulse speed',
          min: 0.2,
          max: 3,
          step: 0.1,
          unit: '×',
          bind: bind(useEnigmaStore, 'streamerSpeed', (v) => useEnigmaStore.getState().setStreamerSpeed(v))
        },
        {
          kind: 'slider',
          id: 'streamerIntensity',
          label: 'Pulse brightness',
          min: 0,
          max: 2,
          step: 0.1,
          unit: '×',
          bind: bind(useEnigmaStore, 'streamerIntensity', (v) => useEnigmaStore.getState().setStreamerIntensity(v))
        }
      ]
    }
  ]
}
