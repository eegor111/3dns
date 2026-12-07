import { PersonStanding } from 'lucide-react'
import type { ExtensionManifest } from '@core/types'
import { registerEntitySource, unregisterEntitySource } from '@core/store'
import { zanatomyGroups } from './zanatomyData'
import {
  buildZAnatomyTreeItems,
  gatherLoadedZAnatomyIds,
  useZAnatomyTreeRevision,
  resolveZAnatomyEntity
} from './zanatomyTree'
import { ZAnatomyPanel } from './ZAnatomyPanel'
import { EyeTrackerScene } from './EyeTrackerScene'
import { zanatomySettings } from './zanatomySettings'
import { useZAnatomyStore, zanatomySourceState } from './zanatomyStore'
import { zanatomyEntitySurfaces } from './zanatomyPalette'
import { searchZAnatomy } from './zanatomySearch'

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
  searchProviders: [
    {
      id: 'zanatomy',
      label: 'Z-Anatomy',
      priority: 0,
      search: searchZAnatomy
    }
  ],
  sceneComponent: EyeTrackerScene,
  settingsSection: zanatomySettings,
  onActivate: () => {
    registerEntitySource({
      id: 'zanatomy',
      groups: zanatomyGroups,
      ...zanatomySourceState(useZAnatomyStore.getState()),
      entitySurfaces: zanatomyEntitySurfaces
    })
  },
  onDeactivate: () => {
    unregisterEntitySource('zanatomy')
  }
}

export default ZAnatomyExtension
