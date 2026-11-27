import { PersonStanding } from 'lucide-react'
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
import { ZAnatomyPanel } from './ZAnatomyPanel'
import { EyeTrackerScene } from './EyeTrackerScene'
import { zanatomySettings } from './zanatomySettings'
import { isZAnatomySystemVisible, useZAnatomyStore } from './zanatomyStore'
import { resolveZAnatomyPalette } from './zanatomyPalette'

/**
 * Z-Anatomy 3D human anatomy dataset extension (CC BY-SA 4.0; see bundles/zanatomy/).
 * Registers its modular GLB meshes, hierarchy tree, tissue palette, entity metadata,
 * live panel, and settings through Core's generic entity & Explorer contracts.
 */
export const ZAnatomyExtension: ExtensionManifest = {
  id: 'zanatomy',
  name: 'Z-Anatomy',
  description: 'Open-source 3D human anatomy meshes, system hierarchy, chunk fidelity, and tissue palettes.',
  icon: PersonStanding,
  category: 'core',
  explorerTrees: [
    {
      id: 'anatomy',
      label: 'Z-Anatomy',
      order: 0,
      supportsVisibilityAll: true,
      getItems: buildZAnatomyTreeItems,
      useRevision: useZAnatomyTreeRevision,
      hideAll: gatherLoadedZAnatomyIds
    }
  ],
  sidebarPanels: [
    {
      id: 'zanatomy',
      icon: PersonStanding,
      label: 'Z-Anatomy',
      component: ZAnatomyPanel,
      defaultPosition: 'right',
      order: 12
    }
  ],
  resolveEntity: resolveZAnatomyEntity,
  sceneComponent: EyeTrackerScene,
  settingsSection: zanatomySettings,
  onActivate: () => {
    const state = useZAnatomyStore.getState()
    registerEntitySource({
      id: 'zanatomy',
      groups: zanatomyGroups,
      assetUrls: zanatomyAssetUrls,
      isGroupVisibleByDefault: isZAnatomyGroupVisibleByDefault,
      isGroupVisible: (group) => isZAnatomySystemVisible(useZAnatomyStore.getState().visibleSystems, group),
      includeDetail: state.chunkMode === 'anatomical',
      tagPalette: resolveZAnatomyPalette(state.colorMode, state.customPalette),
      entitySurfaces: {
        'Cornea.l': 'glass',
        'Cornea.r': 'glass',
        'Anterior chamber of eyeball.l': 'clear',
        'Anterior chamber of eyeball.r': 'clear',
        'Anterior segment of eyeball.l': 'clear',
        'Anterior segment of eyeball.r': 'clear',
        'Lens.l': 'dark-glass',
        'Lens.r': 'dark-glass'
      }
    })
    // Ensure persisted editChunkMode syncs into core registry on activation
    state.setEditChunkMode(state.editChunkMode)
  },
  onDeactivate: () => {
    unregisterEntitySource('zanatomy')
  }
}

export default ZAnatomyExtension
