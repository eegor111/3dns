import { Share2 } from 'lucide-react'
import type { ExtensionManifest } from '@core/types'
import { useStore } from '@core/store'
import { YeoCard } from './YeoCard'
import { YeoPanel } from './YeoPanel'
import {
  findYeoNetwork,
  getYeoTreeItems,
  loadYeoTree,
  regionsForEntity,
  resolveYeoEntity,
  useYeoStore,
  useYeoTreeRevision
} from './yeoStore'
import { searchYeo } from './yeoSearch'

/**
 * Yeo 2011 extension: the seven resting-state brain networks on the cortical regions.
 * One source; bundle in bundles/yeo/. Anchored purely to canonical FIPAT keys.
 */
export const YeoExtension: ExtensionManifest = {
  id: 'yeo',
  name: 'Yeo 2011',
  description: 'Seven resting-state brain networks (Yeo et al. 2011) on the cortical regions: default mode, executive, limbic and more.',
  icon: Share2,
  explorerTrees: [
    {
      id: 'yeo-networks',
      label: 'Yeo 2011',
      order: 20,
      load: loadYeoTree,
      getItems: getYeoTreeItems,
      useRevision: useYeoTreeRevision
    }
  ],
  sidebarPanels: [
    {
      id: 'yeo',
      icon: Share2,
      label: 'Yeo 2011',
      component: YeoPanel,
      defaultPosition: 'right',
      order: 16
    }
  ],
  onActivate: () => {
    useYeoStore.getState().load()
  },
  onDeactivate: () => {
    const { networks } = useYeoStore.getState()
    if (findYeoNetwork(networks, useStore.getState().selectedNodeId)) {
      useStore.getState().setSelectedNodeId(null)
    }
  },
  resolveEntity: resolveYeoEntity,
  searchProviders: [
    {
      id: 'yeo',
      label: 'Yeo 2011',
      priority: -5,
      load: () => useYeoStore.getState().load(),
      search: searchYeo
    }
  ],
  inspectorContributions: [
    {
      id: 'yeo.network',
      label: 'Yeo 2011',
      icon: Share2,
      opens: 'yeo',
      predicate: (entityId) => {
        const { status, networks, regions } = useYeoStore.getState()
        if (status !== 'ready') return true
        return Boolean(findYeoNetwork(networks, entityId)) || regionsForEntity(regions, entityId).length > 0
      },
      component: YeoCard
    }
  ]
}

export default YeoExtension
