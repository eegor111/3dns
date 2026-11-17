import { Share2 } from 'lucide-react'
import type { ExtensionManifest } from '../../types/engine'
import { YeoCard } from './YeoCard'
import { useYeoStore, regionsForEntity } from './yeoStore'

/**
 * Yeo extension (prototype): the seven Yeo 2011 brain networks on the cortical regions.
 * One source; bundle in bundles/yeo/. For now: an Inspector card only.
 */
export const YeoExtension: ExtensionManifest = {
  id: 'yeo',
  name: 'Yeo brain networks',
  description: 'Seven resting-state brain networks (Yeo et al. 2011) on the cortical regions: default mode, executive, limbic and more.',
  icon: Share2,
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
