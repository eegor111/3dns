import { Network } from 'lucide-react'
import type { ExtensionManifest } from '@core/types'
import { FmaCard } from './FmaCard'
import { fmaSettings } from './fmaSettings'
import { clearFmaHighlight, resolveFmaKeyForEntity } from './fmaStore'
import {
  resolveFmaEntity
} from './fmaTrees'

/**
 * FMA (Foundational Model of Anatomy v5.1.0, CC BY 4.0) ontology extension.
 * Contributes an entity resolver and a
 * two-way Inspector card for supply, drainage, attachments, and pathways.
 */
export const FmaExtension: ExtensionManifest = {
  id: 'fma',
  name: 'FMA',
  description:
    'Foundational Model of Anatomy (v5.1.0) partonomy, arterial/nerve branches, venous tributaries, innervation, and supply relations.',
  icon: Network,
  defaultActive: true,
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
