import { Network } from 'lucide-react'
import type { ExtensionSettingsSection } from '@core/types'
import { bind } from '@core/store'
import { useFmaStore } from './fmaStore'

export const fmaSettings: ExtensionSettingsSection = {
  id: 'fma',
  label: 'FMA Ontology',
  icon: Network,
  priority: 26,
  settings: [
    {
      kind: 'group',
      id: 'fma-explorer',
      title: 'Explorer display',
      aside: 'UI filters only — FMA ontology files stay unaltered',
      children: [
        {
          kind: 'toggle',
          id: 'dimUnmatched',
          label: 'Dim FMA structures without a 3D mesh',
          description: 'Renders FMA entries not yet linked to a loaded 3D mesh in muted text',
          bind: bind(useFmaStore, 'dimUnmatched', (v) => useFmaStore.getState().setDimUnmatched(v))
        },
        {
          kind: 'toggle',
          id: 'hideSmallRoots',
          label: 'Hide small disconnected root fragments in Parts tree',
          description: 'Keeps the FMA Parts tree focused on Adult human body and major systems/regions',
          bind: bind(useFmaStore, 'hideSmallRoots', (v) => useFmaStore.getState().setHideSmallRoots(v))
        }
      ]
    }
  ]
}
