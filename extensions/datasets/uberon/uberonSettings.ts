import { Network } from 'lucide-react'
import { bind } from '@core/store'
import type { ExtensionSettingsSection } from '@core/types'
import { useUberonStore } from './uberonStore'

export const uberonSettings: ExtensionSettingsSection = {
  id: 'uberon',
  label: 'UBERON Ontology',
  icon: Network,
  priority: 27,
  settings: [
    {
      kind: 'group',
      id: 'uberon-trees',
      title: 'Explorer & Matching',
      aside: 'Cross-species human-view ontology',
      children: [
        {
          kind: 'toggle',
          id: 'uberon-dim-unmatched',
          label: 'Dim unmapped ontology terms',
          description:
            'Dim UBERON nodes that have no matching mesh in the currently loaded 3D scene.',
          bind: bind(useUberonStore, 'dimUnmatched', v =>
            useUberonStore.getState().setDimUnmatched(v)
          ),
        },
        {
          kind: 'toggle',
          id: 'uberon-hide-small-roots',
          label: 'Hide tiny disconnected roots',
          description:
            'Filter out small orphan root fragments (< 5 parts or < 3 developmental descendants) in Explorer trees.',
          bind: bind(useUberonStore, 'hideSmallRoots', v =>
            useUberonStore.getState().setHideSmallRoots(v)
          ),
        },
      ],
    },
  ],
}
