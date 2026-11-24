import { Box } from 'lucide-react'
import type { ExtensionManifest } from '@core/types'
import { registerEntitySource, unregisterEntitySource } from '@core/store'
import {
  zanatomyGroups,
  zanatomyAssetUrls,
  isZAnatomyGroupVisibleByDefault
} from './zanatomyData'
import {
  buildZAnatomyTreeItems,
  gatherLoadedZAnatomyIds,
  useZAnatomyTreeRevision,
  resolveZAnatomyEntity
} from './zanatomyTree'
import { zanatomySettings } from './zanatomySettings'
import { useZAnatomyStore } from './zanatomyStore'

/**
 * Z-Anatomy 3D human anatomy dataset extension (CC BY-SA 4.0; see bundles/zanatomy/).
 * Registers its modular GLB meshes, hierarchy tree, entity metadata, and model settings
 * through Core's generic entity & Explorer contracts.
 */
export const ZAnatomyExtension: ExtensionManifest = {
  id: 'zanatomy',
  name: 'Z-Anatomy 3D Model',
  description: 'Open-source 3D human anatomy meshes, system hierarchy, chunk fidelity, and tissue palettes.',
  icon: Box,
  category: 'core',
  explorerTrees: [
    {
      id: 'anatomy',
      label: 'Human Anatomy',
      order: 0,
      supportsVisibilityAll: true,
      getItems: buildZAnatomyTreeItems,
      useRevision: useZAnatomyTreeRevision,
      hideAll: gatherLoadedZAnatomyIds
    }
  ],
  resolveEntity: resolveZAnatomyEntity,
  settingsSection: zanatomySettings,
  onActivate: () => {
    registerEntitySource({
      id: 'zanatomy',
      groups: zanatomyGroups,
      assetUrls: zanatomyAssetUrls,
      isGroupVisibleByDefault: isZAnatomyGroupVisibleByDefault
    })
    // Ensure persisted editChunkMode syncs into core registry on activation
    useZAnatomyStore.getState().setEditChunkMode(useZAnatomyStore.getState().editChunkMode)
  },
  onDeactivate: () => {
    unregisterEntitySource('zanatomy')
  }
}

export default ZAnatomyExtension
