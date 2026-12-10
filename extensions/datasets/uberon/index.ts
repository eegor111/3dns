import { Network } from 'lucide-react'
import type { ExtensionManifest } from '@core/types'
import { UberonCard } from './UberonCard'
import { uberonSettings } from './uberonSettings'
import { clearUberonHighlight, hasUberonMatchForEntity } from './uberonStore'
import {
  resolveUberonEntity
} from './uberonTrees'

/**
 * UBERON ontology extension: cross-species human-view anatomical parts &
 * developmental lineage hierarchies, canonical UBERON CURIE resolution, and
 * Inspector relations card. Data files in public/data/uberon/ are lazy-loaded.
 */
export const manifest: ExtensionManifest = {
  id: 'uberon',
  name: 'UBERON',
  description:
    'Cross-species human-view anatomical ontology (parts, developmental lineage, innervation, vascular supply, and cross-atlas IDs).',
  icon: Network,
  statements: [{ url: `${import.meta.env.BASE_URL}data/uberon/statements.tsv` }],
  resolveEntity: resolveUberonEntity,
  inspectorContributions: [
    {
      id: 'uberon.ontology',
      label: 'UBERON',
      icon: Network,
      priority: 26,
      predicate: hasUberonMatchForEntity,
      component: UberonCard,
    },
  ],
  settingsSection: uberonSettings,
  onDeactivate: clearUberonHighlight,
}

export default manifest
