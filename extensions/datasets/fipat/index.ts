import { BookOpen } from 'lucide-react'
import type { ExtensionManifest } from '@core/types'
import { FipatCard } from './FipatCard'
import { fipatSettings } from './fipatSettings'
import { resolveFipatKeyForEntity } from './fipatStore'
import {
  getTa2TreeItems,
  getTnaTreeItems,
  loadTa2ExplorerTree,
  loadTnaExplorerTree,
  resolveFipatEntity,
  useFipatTreeRevision
} from './fipatTrees'

/**
 * FIPAT terminology extension: official TA2 (whole body) and TNA (neuroanatomy & sense organs)
 * hierarchies, canonical ID resolution (TNA:<uid> / TA2:<id>), and Inspector terminology card.
 * Data files in public/data/fipat/ are lazy-loaded on first use (0 KB fetched at boot).
 */
export const FipatExtension: ExtensionManifest = {
  id: 'fipat',
  name: 'FIPAT',
  description:
    'Official Terminologia Neuroanatomica (TNA) and Terminologia Anatomica (TA2 v2.07) hierarchies, canonical IDs, Latin names, and FIPAT notes.',
  icon: BookOpen,
  defaultActive: true,
  explorerTrees: [
    {
      id: 'fipat-tna',
      label: 'Terminologia Neuroanatomica',
      arrangementLabel: 'Neuroanatomy (TNA)',
      order: 5,
      supportsVisibilityAll: true,
      load: loadTnaExplorerTree,
      getItems: getTnaTreeItems,
      useRevision: useFipatTreeRevision
    },
    {
      id: 'fipat-ta2',
      label: 'Terminologia Anatomica 2',
      arrangementLabel: 'Whole Body (TA2)',
      order: 6,
      supportsVisibilityAll: true,
      load: loadTa2ExplorerTree,
      getItems: getTa2TreeItems,
      useRevision: useFipatTreeRevision
    }
  ],
  resolveEntity: resolveFipatEntity,
  inspectorContributions: [
    {
      id: 'fipat.terminology',
      label: 'FIPAT',
      icon: BookOpen,
      priority: 10,
      predicate: (entityId) => Boolean(resolveFipatKeyForEntity(entityId)),
      component: FipatCard
    }
  ],
  settingsSection: fipatSettings
}

export default FipatExtension
