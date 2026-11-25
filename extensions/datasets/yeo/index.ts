import { Share2 } from 'lucide-react'
import type { ExtensionManifest } from '@core/types'
import { YeoCard } from './YeoCard'
import {
  getYeoTreeItems,
  loadYeoTree,
  regionsForEntity,
  useYeoStore,
  useYeoTreeRevision
} from './yeoStore'

/**
 * Yeo extension: the seven Yeo 2011 brain networks on the cortical regions.
 * One source; bundle in bundles/yeo/. Anchored purely to canonical FIPAT keys.
 */
export const YeoExtension: ExtensionManifest = {
  id: 'yeo',
  name: 'Yeo brain networks',
  description: 'Seven resting-state brain networks (Yeo et al. 2011) on the cortical regions: default mode, executive, limbic and more.',
  icon: Share2,
  explorerTrees: [
    {
      id: 'yeo-networks',
      label: 'Yeo 2011 brain networks',
      order: 20,
      load: loadYeoTree,
      getItems: getYeoTreeItems,
      useRevision: useYeoTreeRevision
    }
  ],
  onActivate: () => {
    useYeoStore.getState().load()
  },
  inspectorContributions: [
    {
      id: 'yeo.network',
      label: 'Brain network · Yeo 2011',
      predicate: (entityId) => {
        const { status, regions } = useYeoStore.getState()
        return status !== 'ready' || regionsForEntity(regions, entityId).length > 0
      },
      component: YeoCard
    }
  ]
}

export default YeoExtension
