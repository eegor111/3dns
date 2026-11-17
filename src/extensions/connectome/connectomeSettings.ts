import { Network, Spline, Zap } from 'lucide-react'
import type { ExtensionSettingsSection } from '../../types/engine'
import { bind } from '../../store/bind'
import { useConnectomeStore } from './connectomeStore'

/** How the connectome is drawn. What is shown (density, direction, tone, circuits) stays in the Connectome panel. */
export const connectomeSettings: ExtensionSettingsSection = {
  id: 'connectome',
  label: 'Connectome',
  icon: Network,
  settings: [
    {
      kind: 'group', id: 'geometry', title: 'Geometry', icon: Spline, children: [
        {
          kind: 'choice', id: 'curveMode', label: 'Pathway routing',
          options: [
            { value: 'anatomical_spline', label: 'Anatomical curves', title: 'Bend tracts along white-matter corridors' },
            { value: 'straight', label: 'Straight lines', title: 'Direct lines between regions' }
          ],
          bind: bind(useConnectomeStore, 'curveMode')
        },
        { kind: 'slider', id: 'nodeScale', label: 'Node size', min: 0.05, max: 1.5, step: 0.05, unit: '×', bind: bind(useConnectomeStore, 'nodeScale') }
      ]
    },
    {
      kind: 'group', id: 'pulses', title: 'Signal pulses', icon: Zap, children: [
        { kind: 'slider', id: 'streamerSpeed', label: 'Pulse speed', min: 0.2, max: 3, step: 0.1, unit: '×', bind: bind(useConnectomeStore, 'streamerSpeed') },
        { kind: 'slider', id: 'streamerIntensity', label: 'Pulse brightness', min: 0, max: 2, step: 0.1, unit: '×', bind: bind(useConnectomeStore, 'streamerIntensity') }
      ]
    }
  ]
}
