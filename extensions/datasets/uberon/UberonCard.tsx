import React, { useEffect, useMemo, useState } from 'react'
import {
  hoverEntity,
  useCrosswalkStore,
  useEntityRegistry,
  useStore,
} from '@core/store'
import { List, ListItem, Note } from '@core/ui'
import type { UberonStatement } from './types'
import {
  findUberonEntityIds,
  formatUberonLabel,
  getUberonDatasetMeta,
  getUberonEntry,
  getUberonStatementsFor,
  resolveUberonKeyForEntity,
  toggleUberonHighlightGroup,
  useUberonStore,
} from './uberonStore'

const INITIAL_GROUP_LIMIT = 8

interface PredicateLabels {
  out: string
  in: string
  order: number
}

const PREDICATE_LABELS: Record<string, PredicateLabels> = {
  'BFO:0000050': { out: 'Part of', in: 'Has parts', order: 1 },
  'RO:0002202': { out: 'Develops from', in: 'Develops into', order: 2 },
  'RO:0002207': { out: 'Directly develops from', in: 'Directly develops into', order: 3 },
  'RO:0002134': { out: 'Innervates', in: 'Innervated by', order: 4 },
  'RO:0020101': { out: 'Supplies blood to', in: 'Blood supplied by', order: 5 },
  'RO:0020102': { out: 'Drains blood from', in: 'Blood drained by', order: 6 },
  'RO:0002380': { out: 'Branching part of', in: 'Has branching parts', order: 7 },
  'RO:0002252': { out: 'Connecting branch of', in: 'Has connecting branches', order: 8 },
  'RO:0002376': { out: 'Tributary of', in: 'Receives tributaries', order: 9 },
  'UBERON_REL:extends_fibers_into': {
    out: 'Extends fibers into',
    in: 'Receives fibers from',
    order: 10,
  },
  'RO:0002176': { out: 'Connects', in: 'Connected via', order: 11 },
  'RO:0002170': { out: 'Connected to', in: 'Connected from', order: 12 },
  'RO:0002570': { out: 'Conduit for', in: 'Passes through conduit', order: 13 },
  'UBERON_REL:channel_for': { out: 'Channel for', in: 'Passes through channel', order: 14 },
  'UBERON_REL:channels_from': { out: 'Channels from', in: 'Channels toward', order: 15 },
  'UBERON_REL:channels_into': { out: 'Channels into', in: 'Receives channel from', order: 16 },
  'UBERON_REL:anastomoses_with': { out: 'Anastomoses with', in: 'Anastomosed with', order: 17 },
  'RO:0002371': { out: 'Attaches to', in: 'Attachment site for', order: 18 },
  'RO:0002177': { out: 'Attaches to part of', in: 'Part receives attachment', order: 19 },
  'RO:0002372': { out: 'Muscle origin', in: 'Originates muscle', order: 20 },
  'RO:0002373': { out: 'Muscle insertion', in: 'Insertion of muscle', order: 21 },
  'RO:0002568': { out: 'Muscle antagonist', in: 'Antagonist of', order: 22 },
  'RO:0002150': { out: 'Continuous with', in: 'Continuous from', order: 23 },
  'RO:0001025': { out: 'Located in', in: 'Contains', order: 24 },
  'RO:0002220': { out: 'Adjacent to', in: 'Adjacent from', order: 25 },
  'RO:0002219': { out: 'Surrounded by', in: 'Surrounds', order: 26 },
  'RO:0002007': { out: 'Bounding layer of', in: 'Bounded by layer', order: 27 },
  'RO:0002000': { out: 'Boundary of', in: 'Has boundary', order: 28 },
  'RO:0002572': { out: 'Luminal space of', in: 'Has luminal space', order: 29 },
  'RO:0002571': { out: 'Lumen of', in: 'Has lumen', order: 30 },
  'RO:0002225': { out: 'Develops from part of', in: 'Parts develop into', order: 31 },
  'RO:0002254': {
    out: 'Developmental contribution from',
    in: 'Contributes developmentally to',
    order: 32,
  },
  'RO:0002256': { out: 'Induced by', in: 'Developmentally induces', order: 33 },
  'RO:0002226': { out: 'Develops in', in: 'Site of development of', order: 34 },
  'RO:0002387': { out: 'Can develop into', in: 'Potential precursor of', order: 35 },
  'RO:0002385': {
    out: 'Can directly develop into',
    in: 'Direct potential precursor of',
    order: 36,
  },
  'RO:0002494': { out: 'Transformation of', in: 'Transforms into', order: 37 },
  'RO:0002495': {
    out: 'Immediate transformation of',
    in: 'Immediately transforms into',
    order: 38,
  },
  'RO:0002285': { out: 'Developmentally replaces', in: 'Developmentally replaced by', order: 39 },
}

function formatFallbackPredicate(raw: string, dir: 'out' | 'in'): string {
  const clean = raw.replace(/^UBERON_REL:/, '').replace(/_/g, ' ')
  const titled = clean.charAt(0).toUpperCase() + clean.slice(1)
  return dir === 'out' ? titled : `${titled} (inverse)`
}

function getPredicateTitle(st: UberonStatement, dir: 'out' | 'in'): { title: string; order: number } {
  const mapped = PREDICATE_LABELS[st.predicate]
  if (mapped) {
    return {
      title: dir === 'out' ? mapped.out : mapped.in,
      order: mapped.order * 2 + (dir === 'out' ? 0 : 1),
    }
  }
  return {
    title: formatFallbackPredicate(st.sourcePredicate || st.predicate, dir),
    order: 100 + (dir === 'out' ? 0 : 1),
  }
}

interface RelationGroup {
  key: string
  title: string
  order: number
  targets: string[]
  matchedCount: number
}

const badgeStyle: React.CSSProperties = {
  display: 'inline-block',
  fontSize: '11px',
  padding: '1px 6px',
  borderRadius: '3px',
  background: 'var(--bg-hover)',
  color: 'var(--text-secondary)',
  border: '1px solid var(--ui-border)',
}

const actionBtnStyle: React.CSSProperties = {
  fontSize: '11px',
  padding: '2px 7px',
  borderRadius: '3px',
  background: 'var(--bg-hover)',
  color: 'var(--text-primary)',
  border: '1px solid var(--ui-border)',
  cursor: 'pointer',
}

const sectionHeaderStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '8px',
  marginTop: '10px',
  marginBottom: '4px',
}

/**
 * Inspector card for Uber-anatomy ontology (UBERON).
 * Displays curated definitions, cross-atlas identifiers, two-way grouped structural
 * and developmental relations, and 3D scene highlighting.
 */
export const UberonCard: React.FC<{ entityId: string }> = ({ entityId }) => {
  const status = useUberonStore(s => s.status)
  const error = useUberonStore(s => s.error)
  const revision = useUberonStore(s => s.revision)
  const activeHighlightKey = useUberonStore(s => s.activeHighlightKey)
  const load = useUberonStore(s => s.load)
  const entityRev = useEntityRegistry(s => s.revision)
  const crosswalkRev = useCrosswalkStore(s => s.revision)

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (status === 'idle') void load()
  }, [status, load])

  const resolved = useMemo(() => {
    void revision
    void entityRev
    void crosswalkRev
    if (status !== 'ready') return null
    return resolveUberonKeyForEntity(entityId)
  }, [entityId, status, revision, entityRev, crosswalkRev])

  const entry = useMemo(() => {
    void revision
    return resolved ? getUberonEntry(resolved.uberonId) : undefined
  }, [resolved, revision])

  const relationGroups = useMemo<RelationGroup[]>(() => {
    void revision
    void entityRev
    void crosswalkRev
    if (!resolved) return []

    const { outgoing, incoming } = getUberonStatementsFor(resolved.uberonId)
    const buckets = new Map<
      string,
      { title: string; order: number; targets: string[]; seen: Set<string> }
    >()

    const addEdge = (st: UberonStatement, dir: 'out' | 'in') => {
      const target = dir === 'out' ? st.object : st.subject
      if (!target || target === resolved.uberonId) return
      const key = `${resolved.uberonId}:${st.predicate}:${dir}`
      let bucket = buckets.get(key)
      if (!bucket) {
        const meta = getPredicateTitle(st, dir)
        bucket = { title: meta.title, order: meta.order, targets: [], seen: new Set() }
        buckets.set(key, bucket)
      }
      if (!bucket.seen.has(target)) {
        bucket.seen.add(target)
        bucket.targets.push(target)
      }
    }

    for (const st of outgoing) addEdge(st, 'out')
    for (const st of incoming) addEdge(st, 'in')

    const groups: RelationGroup[] = []
    for (const [key, bucket] of buckets) {
      bucket.targets.sort((a, b) =>
        formatUberonLabel(a).localeCompare(formatUberonLabel(b))
      )
      let matchedCount = 0
      for (const target of bucket.targets) {
        if (findUberonEntityIds(target, resolved.side).length > 0) matchedCount++
      }
      groups.push({
        key,
        title: bucket.title,
        order: bucket.order,
        targets: bucket.targets,
        matchedCount,
      })
    }

    groups.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title))
    return groups
  }, [resolved, revision, entityRev, crosswalkRev])

  if (status === 'error') {
    return <Note>UBERON unavailable: {error ?? 'load error'}</Note>
  }

  if (status !== 'ready') {
    if (entityId.startsWith('UBERON:')) {
      return <Note>Loading UBERON ontology…</Note>
    }
    return null
  }

  if (!resolved || !entry) return null

  const meta = getUberonDatasetMeta()
  const isHra = entry.subsets?.includes('human_reference_atlas') ?? false
  const sideLabel =
    resolved.side === 'left' ? 'Left' : resolved.side === 'right' ? 'Right' : null

  const atlasTags: string[] = [resolved.uberonId]
  if (isHra) atlasTags.push('HRA')
  if (sideLabel) atlasTags.push(sideLabel)
  for (const id of entry.hba?.slice(0, 2) ?? []) atlasTags.push(id)
  for (const id of entry.dhba?.slice(0, 2) ?? []) atlasTags.push(id)
  for (const id of entry.neuronames?.slice(0, 2) ?? []) atlasTags.push(id)
  for (const id of entry.mesh?.slice(0, 2) ?? []) atlasTags.push(id)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div>
        <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
          {formatUberonLabel(resolved.uberonId)}
        </div>
        {entry.la && (
          <div style={{ fontSize: '11.5px', fontStyle: 'italic', color: 'var(--text-secondary)' }}>
            {entry.la}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
        {atlasTags.map(tag => (
          <span key={tag} style={badgeStyle}>
            {tag}
          </span>
        ))}
      </div>

      {resolved.viaBase && sideLabel && (
        <Note>
          Showing general unsided UBERON term for the {sideLabel.toLowerCase()} structure.
        </Note>
      )}

      {entry.def && (
        <div style={{ fontSize: '12px', lineHeight: 1.45, color: 'var(--text-primary)' }}>
          {entry.def}
        </div>
      )}

      {entry.synonyms && entry.synonyms.length > 0 && (
        <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)' }}>
          <strong>Also known as:</strong> {entry.synonyms.slice(0, 6).join(' · ')}
        </div>
      )}

      {relationGroups.map(group => {
        const isExpanded = expandedGroups[group.key] ?? false
        const visibleTargets = isExpanded
          ? group.targets
          : group.targets.slice(0, INITIAL_GROUP_LIMIT)
        const isHighlighted = activeHighlightKey === group.key

        return (
          <div key={group.key}>
            <div style={sectionHeaderStyle}>
              <span
                style={{
                  fontSize: '11.5px',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                }}
              >
                {group.title} ({group.targets.length})
              </span>
              {group.matchedCount > 0 && (
                <button
                  type="button"
                  style={actionBtnStyle}
                  onClick={() =>
                    toggleUberonHighlightGroup(group.key, group.targets, resolved.side)
                  }
                >
                  {isHighlighted ? 'Clear 3D' : `Highlight ${group.matchedCount} in 3D`}
                </button>
              )}
            </div>

            <List>
              {visibleTargets.map(targetId => {
                const matched = findUberonEntityIds(targetId, resolved.side)
                const primaryEntity = matched[0]
                return (
                  <ListItem
                    key={targetId}
                    title={formatUberonLabel(targetId)}
                    subtitle={
                      primaryEntity ? `${targetId} · in 3D scene` : targetId
                    }
                    onMouseEnter={() => {
                      if (primaryEntity) hoverEntity(primaryEntity)
                    }}
                    onMouseLeave={() => {
                      if (primaryEntity) hoverEntity(null)
                    }}
                    onClick={() => {
                      useStore.getState().setSelectedNodeId(primaryEntity ?? targetId)
                    }}
                  />
                )
              })}
            </List>

            {group.targets.length > INITIAL_GROUP_LIMIT && (
              <div style={{ marginTop: '4px' }}>
                <button
                  type="button"
                  style={actionBtnStyle}
                  onClick={() =>
                    setExpandedGroups(prev => ({
                      ...prev,
                      [group.key]: !isExpanded,
                    }))
                  }
                >
                  {isExpanded ? 'Show fewer' : `Show all ${group.targets.length}`}
                </button>
              </div>
            )}
          </div>
        )
      })}

      <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '4px' }}>
        {meta.source} · {meta.licence}
      </div>
    </div>
  )
}
