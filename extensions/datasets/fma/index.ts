import { Network } from 'lucide-react'
import type { ExtensionManifest } from '@core/types'
import { FmaCard } from './FmaCard'
import { fmaSettings } from './fmaSettings'
import { clearFmaHighlight, resolveFmaKeyForEntity } from './fmaStore'
import {
  getBranchesTreeItems,
  getPartsTreeItems,
  getTributariesTreeItems,
  loadBranchesTree,
  loadPartsTree,
  loadTributariesTree,
  resolveFmaEntity,
  useFmaTreeRevision
} from './fmaTrees'

/**
 * FMA (Foundational Model of Anatomy v5.1.0, CC BY 4.0) ontology extension.
 * Contributes lazy-loaded Parts, Branches, and Tributaries Explorer trees and a
 * two-way Inspector card for supply, drainage, attachments, and pathways.
 */
export const FmaExtension: ExtensionManifest = {
  id: 'fma',
  name: 'FMA',
  description:
    'Foundational Model of Anatomy (v5.1.0) partonomy, arterial/nerve branches, venous tributaries, innervation, and supply relations.',
  icon: Network,
  defaultActive: true,
  explorerTrees: [
    {
      id: 'fma-parts',
      label: 'FMA · Parts',
      arrangementLabel: 'Parts (part of)',
      order: 7,
      load: loadPartsTree,
      getItems: getPartsTreeItems,
      useRevision: useFmaTreeRevision
    },
    {
      id: 'fma-branches',
      label: 'FMA · Branches',
      arrangementLabel: 'Branches (branch of)',
      order: 8,
      load: loadBranchesTree,
      getItems: getBranchesTreeItems,
      useRevision: useFmaTreeRevision
    },
    {
      id: 'fma-tributaries',
      label: 'FMA · Tributaries',
      arrangementLabel: 'Tributaries (tributary of)',
      order: 9,
      load: loadTributariesTree,
      getItems: getTributariesTreeItems,
      useRevision: useFmaTreeRevision
    }
  ],
  statements: [{ url: `${import.meta.env.BASE_URL}data/fma/statements.tsv` }],
  resolveEntity: resolveFmaEntity,
  inspectorContributions: [
    {
      id: 'fma.relations',
      label: 'FMA Ontology',
      icon: Network,
      priority: 25,
      predicate: (entityId) => Boolean(resolveFmaKeyForEntity(entityId)),
      component: FmaCard
    }
  ],
  settingsSection: fmaSettings,
  onDeactivate: clearFmaHighlight
}

export default FmaExtension
