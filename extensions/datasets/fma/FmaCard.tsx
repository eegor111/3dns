import React, { useEffect, useMemo, useState } from 'react'
import { CornerUpRight } from 'lucide-react'
import {
  findNodeAndPath,
  getEntityIdsByStructure,
  hierarchyData,
  hoverEntity,
  useCrosswalkStore,
  useEntityRegistry,
  useStore
} from '@core/store'
import { List, ListItem, Note } from '@core/ui'
import {
  getFmaIncoming,
  getFmaLabel,
  getFmaMeta,
  getFmaOutgoing,
  getFmaRecord,
  resolveFmaKeyForEntity,
  useFmaStore
} from './fmaStore'
import type { FmaRelationItem } from './types'

const SHOWN = 6

const SUBTYPE_HINT: Record<string, string> = {
  regional_part_of: 'regional',
  constitutional_part_of: 'constitutional',
  systemic_part_of: 'systemic',
  related_part_of: 'related',
  branch__continuity_: 'continuity',
  primary_segmental_supply_of: 'primary',
  secondary_segmental_supply_of: 'secondary',
  continuous_proximally_with: 'proximal',
  continuous_with: 'continuous'
}

interface SectionSpec {
  id: string
  title: string
  items: FmaRelationItem[]
  allowHighlightAll?: boolean
}

const badgeStyle: React.CSSProperties = {
  display: 'inline-block',
  fontSize: '11px',
  padding: '1px 6px',
  borderRadius: '3px',
  background: 'var(--bg-hover)',
  color: 'var(--text-secondary)',
  border: '1px solid var(--ui-border)'
}

const linkBtnStyle: React.CSSProperties = {
  background: 'none',
  border: 'none',
  padding: 0,
  cursor: 'pointer',
  color: 'var(--text-interactive)',
  fontSize: 'var(--text-xs)'
}

function dedupeItems(items: FmaRelationItem[]): FmaRelationItem[] {
  const seen = new Set<string>()
  const out: FmaRelationItem[] = []
  for (const item of items) {
    const k = `${item.targetId}|${item.sourcePredicate}`
    if (!seen.has(k)) {
      seen.add(k)
      out.push(item)
    }
  }
  return out.sort((a, b) => a.label.localeCompare(b.label))
}

/**
 * Inspector card for the Foundational Model of Anatomy (FMA v5.1.0, CC BY 4.0).
 * Shows FMA class metadata, definition, and two-way structural/vascular/innervation/pathway
 * statements with hover highlighting, click hopping, and 3D territory "Highlight all".
 */
export const FmaCard: React.FC<{ entityId: string }> = ({ entityId }) => {
  const status = useFmaStore(s => s.status)
  const revision = useFmaStore(s => s.revision)
  const load = useFmaStore(s => s.load)
  const highlightedGroupKey = useFmaStore(s => s.highlightedGroupKey)
  const toggleHighlightGroup = useFmaStore(s => s.toggleHighlightGroup)

  const cwRev = useCrosswalkStore(s => s.revision)
  const entityRev = useEntityRegistry(s => s.revision)
  const setSelectedNodeId = useStore(s => s.setSelectedNodeId)
  const setTargetBounds = useStore(s => s.setTargetBounds)

  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({})
  const [expandedForEntity, setExpandedForEntity] = useState<string>(entityId)

  const resolved = useMemo(() => {
    void cwRev
    void entityRev
    return resolveFmaKeyForEntity(entityId)
  }, [entityId, cwRev, entityRev])

  useEffect(() => {
    if (resolved) {
      void load()
    }
  }, [resolved, load])

  const fmaId = resolved?.fmaId ?? null
  const record = useMemo(() => {
    void revision
    return fmaId ? getFmaRecord(fmaId) : undefined
  }, [fmaId, revision])

  const sections = useMemo<SectionSpec[]>(() => {
    void revision
    if (!fmaId || status !== 'ready' || !record) return []

    const outgoing = getFmaOutgoing(fmaId)
    const incoming = getFmaIncoming(fmaId)

    const bucket = new Map<string, FmaRelationItem[]>()
    const push = (secId: string, targetId: string, sourcePredicate: string, predicate: string) => {
      const list = bucket.get(secId)
      const item: FmaRelationItem = {
        targetId,
        label: getFmaLabel(targetId),
        sourcePredicate,
        predicate
      }
      if (list) list.push(item)
      else bucket.set(secId, [item])
    }

    for (const s of outgoing) {
      if (s.predicate === 'BFO:0000050') push('part_of', s.object, s.sourcePredicate, s.predicate)
      else if (s.predicate === 'RO:0002380') push('branch_of', s.object, s.sourcePredicate, s.predicate)
      else if (s.predicate === 'RO:0002376') push('tributary_of', s.object, s.sourcePredicate, s.predicate)
      else if (s.predicate === 'RO:0002134') push('innervates', s.object, s.sourcePredicate, s.predicate)
      else if (s.predicate === 'RO:0020101') push('arterial_supplies', s.object, s.sourcePredicate, s.predicate)
      else if (s.predicate === 'RO:0020102') push('venous_drains', s.object, s.sourcePredicate, s.predicate)
      else if (s.predicate === 'RO:0002179') push('lymph_drains', s.object, s.sourcePredicate, s.predicate)
      else if (s.sourcePredicate === 'drains_into') push('drains_into', s.object, s.sourcePredicate, s.predicate)
      else if (
        s.sourcePredicate === 'segmental_supply_of' ||
        s.sourcePredicate === 'primary_segmental_supply_of' ||
        s.sourcePredicate === 'secondary_segmental_supply_of'
      ) {
        push('segmental_supplies', s.object, s.sourcePredicate, s.predicate)
      } else if (
        s.sourcePredicate === 'sends_output_to' ||
        s.sourcePredicate === 'afferent_to' ||
        s.sourcePredicate === 'projects_to'
      ) {
        push('outputs', s.object, s.sourcePredicate, s.predicate)
      } else if (s.sourcePredicate === 'projects_from') {
        push('inputs', s.object, s.sourcePredicate, s.predicate)
      } else if (
        s.predicate === 'RO:0002371' ||
        s.predicate === 'RO:0002372' ||
        s.predicate === 'RO:0002373' ||
        s.sourcePredicate === 'articulates_with'
      ) {
        push('attachments', s.object, s.sourcePredicate, s.predicate)
      } else if (
        s.predicate === 'RO:0002150' ||
        s.predicate === 'RO:0001025' ||
        s.predicate === 'RO:0002000' ||
        s.predicate === 'RO:0002219' ||
        s.predicate === 'RO:0002220' ||
        s.predicate === 'RO:0002170'
      ) {
        push('spatial', s.object, s.sourcePredicate, s.predicate)
      } else if (s.predicate === 'RO:0002202' || s.predicate === 'RO:0001000') {
        push('development', s.object, s.sourcePredicate, s.predicate)
      }
    }

    for (const s of incoming) {
      if (s.predicate === 'BFO:0000050') push('parts', s.subject, s.sourcePredicate, s.predicate)
      else if (s.predicate === 'RO:0002380') push('branches', s.subject, s.sourcePredicate, s.predicate)
      else if (s.predicate === 'RO:0002376') push('tributaries', s.subject, s.sourcePredicate, s.predicate)
      else if (s.predicate === 'RO:0002134') push('nerve_supply', s.subject, s.sourcePredicate, s.predicate)
      else if (s.predicate === 'RO:0020101') push('arterial_supply', s.subject, s.sourcePredicate, s.predicate)
      else if (s.predicate === 'RO:0020102') push('venous_drainage', s.subject, s.sourcePredicate, s.predicate)
      else if (s.predicate === 'RO:0002179') push('lymphatic_drainage', s.subject, s.sourcePredicate, s.predicate)
      else if (s.sourcePredicate === 'drains_into') push('receives_drainage_from', s.subject, s.sourcePredicate, s.predicate)
      else if (
        s.sourcePredicate === 'segmental_supply_of' ||
        s.sourcePredicate === 'primary_segmental_supply_of' ||
        s.sourcePredicate === 'secondary_segmental_supply_of'
      ) {
        push('segmental_supply', s.subject, s.sourcePredicate, s.predicate)
      } else if (
        s.sourcePredicate === 'sends_output_to' ||
        s.sourcePredicate === 'afferent_to' ||
        s.sourcePredicate === 'projects_to'
      ) {
        push('inputs', s.subject, s.sourcePredicate, s.predicate)
      } else if (s.sourcePredicate === 'projects_from') {
        push('outputs', s.subject, s.sourcePredicate, s.predicate)
      } else if (
        s.predicate === 'RO:0002371' ||
        s.predicate === 'RO:0002372' ||
        s.predicate === 'RO:0002373' ||
        s.sourcePredicate === 'articulates_with'
      ) {
        push('attached_from', s.subject, s.sourcePredicate, s.predicate)
      } else if (s.predicate === 'RO:0002150' || s.sourcePredicate === 'articulates_with') {
        push('spatial', s.subject, s.sourcePredicate, s.predicate)
      }
    }

    for (const parentId of record.isA ?? []) {
      push('is_a', parentId, 'is_a', 'rdfs:subClassOf')
    }

    const orderedDefs: { id: string; title: string; highlight?: boolean }[] = [
      { id: 'nerve_supply', title: 'Nerve supply', highlight: true },
      { id: 'innervates', title: 'Innervates', highlight: true },
      { id: 'arterial_supply', title: 'Arterial supply', highlight: true },
      { id: 'arterial_supplies', title: 'Supplies blood to', highlight: true },
      { id: 'venous_drainage', title: 'Venous drainage', highlight: true },
      { id: 'venous_drains', title: 'Drains blood from', highlight: true },
      { id: 'lymphatic_drainage', title: 'Lymphatic drainage', highlight: true },
      { id: 'lymph_drains', title: 'Drains lymph from', highlight: true },
      { id: 'drains_into', title: 'Drains into', highlight: true },
      { id: 'receives_drainage_from', title: 'Receives drainage from', highlight: true },
      { id: 'segmental_supply', title: 'Segmental nerve supply' },
      { id: 'segmental_supplies', title: 'Segmental supply to', highlight: true },
      { id: 'inputs', title: 'Inputs & afferents', highlight: true },
      { id: 'outputs', title: 'Outputs & projections', highlight: true },
      { id: 'part_of', title: 'Part of' },
      { id: 'parts', title: 'Parts', highlight: true },
      { id: 'branch_of', title: 'Branch of' },
      { id: 'branches', title: 'Branches', highlight: true },
      { id: 'tributary_of', title: 'Tributary of' },
      { id: 'tributaries', title: 'Tributaries', highlight: true },
      { id: 'attachments', title: 'Origin, insertion & attachments', highlight: true },
      { id: 'attached_from', title: 'Attachments received', highlight: true },
      { id: 'spatial', title: 'Continuity & containment', highlight: true },
      { id: 'development', title: 'Develops / derives from' },
      { id: 'is_a', title: 'Kind (is a)' }
    ]

    const out: SectionSpec[] = []
    for (const def of orderedDefs) {
      const items = bucket.get(def.id)
      if (!items || items.length === 0) continue
      out.push({
        id: def.id,
        title: def.title,
        items: dedupeItems(items),
        allowHighlightAll: Boolean(def.highlight)
      })
    }
    return out
  }, [fmaId, status, record, revision])

  if (!resolved) return null
  if (status === 'loading' || status === 'idle') return <Note>Loading FMA ontology…</Note>
  if (status === 'error') return <Note>FMA ontology data could not be loaded.</Note>
  if (!record || !fmaId) return <Note>No FMA class record found for {resolved.fmaId}.</Note>

  const activeExpanded = expandedForEntity === entityId ? expandedSections : {}
  const toggleSection = (secId: string) => {
    if (expandedForEntity !== entityId) {
      setExpandedForEntity(entityId)
      setExpandedSections({ [secId]: true })
      return
    }
    setExpandedSections(prev => ({ ...prev, [secId]: !prev[secId] }))
  }

  const handleSelectTarget = (targetId: string, primaryMesh: string | null) => {
    if (primaryMesh) {
      const match = findNodeAndPath(hierarchyData, primaryMesh)
      setSelectedNodeId(primaryMesh)
      if (match?.node?.center) {
        setTargetBounds({
          center: match.node.center,
          radius: match.node.radius || 0.1
        })
      }
      return
    }
    setSelectedNodeId(targetId)
  }

  const meta = getFmaMeta()

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {/* Header summary */}
      <div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
          <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
            {record.en}
          </span>
          <span style={badgeStyle}>{fmaId}</span>
        </div>
        {record.la && (
          <div style={{ fontSize: '12px', fontStyle: 'italic', color: 'var(--text-secondary)', marginTop: '2px' }}>
            {record.la}
          </div>
        )}
      </div>

      {resolved.viaBase && (
        <Note>
          Showing general (unsided) FMA record; no side-specific FMA class is linked to this selection.
        </Note>
      )}

      {record.def && (
        <div style={{ fontSize: '12px', lineHeight: 1.5, color: 'var(--text-secondary)' }}>
          {record.def}
        </div>
      )}

      {/* Two-way relation sections */}
      {sections.map(sec => {
        const isExpanded = Boolean(activeExpanded[sec.id])
        const shown = isExpanded ? sec.items : sec.items.slice(0, SHOWN)
        const meshTargetIds = sec.items.filter(it => getEntityIdsByStructure(it.targetId).length > 0)
        const groupKey = `${fmaId}:${sec.id}`
        const isLit = highlightedGroupKey === groupKey

        return (
          <div key={sec.id} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
              <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                {sec.title} ({sec.items.length})
              </span>
              {sec.allowHighlightAll && meshTargetIds.length >= 2 && (
                <button
                  type="button"
                  style={linkBtnStyle}
                  onClick={() => toggleHighlightGroup(groupKey, sec.items.map(i => i.targetId))}
                >
                  {isLit ? 'Clear 3D highlight' : `Highlight ${meshTargetIds.length} in 3D`}
                </button>
              )}
            </div>

            <List maxHeight={isExpanded ? 280 : 170}>
              {shown.map(item => {
                const meshes = getEntityIdsByStructure(item.targetId)
                const primaryMesh = meshes[0] ?? null
                const subtype = SUBTYPE_HINT[item.sourcePredicate]
                return (
                  <ListItem
                    key={`${item.targetId}:${item.sourcePredicate}`}
                    title={item.label + (primaryMesh ? '' : ' · not in 3D')}
                    trailing={
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        {subtype && <span style={{ fontSize: '10.5px', color: 'var(--text-secondary)' }}>{subtype}</span>}
                        {primaryMesh && <CornerUpRight size={12} />}
                      </span>
                    }
                    hint={
                      primaryMesh
                        ? `Select ${item.label} (${item.targetId})`
                        : `Not in the 3D model — click to inspect ${item.targetId}`
                    }
                    onClick={() => handleSelectTarget(item.targetId, primaryMesh)}
                    onMouseEnter={() => hoverEntity(primaryMesh)}
                    onMouseLeave={() => hoverEntity(null)}
                  />
                )
              })}
            </List>

            {sec.items.length > SHOWN && (
              <button
                type="button"
                style={{ ...linkBtnStyle, alignSelf: 'flex-start' }}
                onClick={() => toggleSection(sec.id)}
              >
                {isExpanded ? 'Show fewer' : `Show all ${sec.items.length}`}
              </button>
            )}
          </div>
        )
      })}

      {sections.length === 0 && (
        <Note>No structural or supply relations recorded on {fmaId}.</Note>
      )}

      <Note>
        Source: {meta.source} (v{meta.version}, {meta.licence}). Relationships shown are anatomical
        definitions (1-hop, unmerged).
      </Note>
    </div>
  )
}
