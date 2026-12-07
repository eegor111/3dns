import { Network } from 'lucide-react'
import type { ExtensionManifest } from '@core/types'
import { UberonCard } from './UberonCard'
import { uberonSettings } from './uberonSettings'
import { clearUberonHighlight, hasUberonMatchForEntity } from './uberonStore'
import {
  buildUberonArrangementRoots,
  loadDevelopmentExplorerTree,
  loadPartsExplorerTree,
  resolveUberonEntity,
  useUberonTreeRevision,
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
  explorerTrees: [
    {
      id: 'uberon-parts',
      label: 'UBERON — Anatomical Parts',
      arrangementLabel: 'Anatomical Parts (part of)',
      order: 10,
      load: loadPartsExplorerTree,
      getItems: () => buildUberonArrangementRoots('parts'),
      useRevision: useUberonTreeRevision,
    },
    {
      id: 'uberon-development',
      label: 'UBERON — Developmental Lineage',
      arrangementLabel: 'Developmental Lineage (develops from)',
      order: 11,
      load: loadDevelopmentExplorerTree,
      getItems: () => buildUberonArrangementRoots('development'),
      useRevision: useUberonTreeRevision,
    },
  ],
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
