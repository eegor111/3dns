import React, { useEffect, useMemo, useState } from 'react'
import { CornerUpRight } from 'lucide-react'
import { hoverEntity, useStore } from '../../store/useStore'
import { useActiveExtensions } from '../../store/extensionStore'
import { getEquivalentIds, useCrosswalkStore } from '../../store/crosswalkRegistry'
import { getEntityIdsByStructure } from '../../store/entityLinks'
import { resolveEntityKey, resolveEntityMetadata } from '../../store/entityMeta'
import { getStatementsAbout, loadStatements, useStatementsStore } from '../../store/statementsRegistry'
import type { StatementHit } from '../../store/statementsRegistry'
import { useExplorerStore } from '../explorer/explorerStore'
import { selectEntity } from '../explorer/explorerActions'
import { List, ListItem, Note } from '../controls'

/** Verb groups (relations.json `group`), most useful first */
const GROUP_ORDER = [
  'wiring', 'nerves', 'vessels and flow', 'parts', 'connections', 'muscles and joints',
  'place', 'development', 'cell traits', 'species', 'position'
]
const SHOWN = 4

interface OtherEnd {
  /** ID to select / light: a FIPAT key when the other end has one, else the ID the source used */
  targetId: string
  sources: Set<string>
  hits: StatementHit[]
}

interface Wording {
  wording: string
  others: OtherEnd[]
}

interface Group {
  name: string
  wordings: Wording[]
  count: number
}

/** Prefer an ID the 3D model and Explorer know (FIPAT), then the source's own ID */
function preferredId(otherId: string): string {
  const cluster = getEquivalentIds(otherId)
  return cluster.find(id => id.startsWith('TNA:') || id.startsWith('TA2:')) ?? otherId
}

function groupHits(hits: StatementHit[]): Group[] {
  const byGroup = new Map<string, Map<string, Map<string, OtherEnd>>>()
  for (const hit of hits) {
    const group = hit.verb?.group ?? 'other'
    const byWording = byGroup.get(group) ?? new Map<string, Map<string, OtherEnd>>()
    byGroup.set(group, byWording)
    const others = byWording.get(hit.wording) ?? new Map<string, OtherEnd>()
    byWording.set(hit.wording, others)
    // Same structure named by two sources (FMA ID, UBERON ID) = one row with two source badges
    const canon = getEquivalentIds(hit.otherId)[0] ?? hit.otherId
    const end = others.get(canon) ?? { targetId: preferredId(hit.otherId), sources: new Set<string>(), hits: [] }
    end.sources.add(hit.extensionId)
    end.hits.push(hit)
    others.set(canon, end)
  }
  const rank = (g: string) => {
    const i = GROUP_ORDER.indexOf(g)
    return i < 0 ? GROUP_ORDER.length : i
  }
  return [...byGroup.entries()]
    .map(([name, byWording]) => {
      const wordings = [...byWording.entries()]
        .map(([wording, others]) => ({
          wording,
          // Rows more sources agree on first
          others: [...others.values()].sort((a, b) => b.sources.size - a.sources.size)
        }))
        .sort((a, b) => b.others.length - a.others.length)
      return { name, wordings, count: wordings.reduce((n, w) => n + w.others.length, 0) }
    })
    .sort((a, b) => rank(a.name) - rank(b.name))
}

/**
 * PARKED (2026-12-06, maintainer): not mounted. Inspector stays one card per dataset (ADR 0012); a unified
 * cross-source "Relations" view (window or panel) may reuse this later. "Connections" was misleading
 * in a nervous-system app.
 *
 * Connections: what every running source says about the selection, grouped by verb (ADR 0016, 0018).
 * Reads Core's statements index; the same structure named by several sources shows once, with each
 * source as a badge. Hover lights the other end, click selects it.
 */
export const ConnectionsCard: React.FC<{ entityId: string }> = ({ entityId }) => {
  const status = useStatementsStore(s => s.status)
  const revision = useStatementsStore(s => s.revision)
  const crosswalkRevision = useCrosswalkStore(s => s.revision)
  const activeExtensions = useActiveExtensions()
  const loadedTrees = useExplorerStore(s => s.loadedTrees)
  const setSelectedNodeId = useStore(s => s.setSelectedNodeId)
  // Which wording lists are expanded; belongs to one selection
  const [expanded, setExpanded] = useState<{ entityId: string; keys: string[] }>({ entityId: '', keys: [] })

  // Sources change when extensions start or stop; loading is a no-op when nothing is new
  useEffect(() => { void loadStatements() }, [activeExtensions])

  const key = useMemo(() => resolveEntityKey(entityId) ?? entityId, [entityId])
  const groups = useMemo(
    () => (revision >= 0 && crosswalkRevision >= 0 ? groupHits(getStatementsAbout(key, { includeBase: true })) : []),
    [key, revision, crosswalkRevision]
  )
  const names = useMemo(
    () => Object.fromEntries(activeExtensions.map(e => [e.id, e.name || e.label || e.id])),
    [activeExtensions]
  )

  if (status === 'loading' || status === 'idle') return <Note>Loading statements…</Note>
  if (status === 'error') return <Note>Statements could not be loaded.</Note>
  if (groups.length === 0) return <Note>No active source says how this connects to anything.</Note>

  const open = expanded.entityId === entityId ? expanded.keys : []
  const toggle = (k: string) =>
    setExpanded({ entityId, keys: open.includes(k) ? open.filter(x => x !== k) : [...open, k] })

  const labelOf = (id: string) =>
    resolveEntityMetadata(id, activeExtensions, loadedTrees)?.label ?? id

  return (
    <div>
      <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: 6 }}>
        What the active sources say · hover to light up, click to select
      </div>
      {groups.map(group => (
        <div key={group.name} style={{ marginBottom: 10 }}>
          <div style={{ fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-secondary)', marginBottom: 4 }}>
            {group.name} · {group.count}
          </div>
          {group.wordings.map(({ wording, others }) => {
            const k = `${group.name}|${wording}`
            const isOpen = open.includes(k)
            const shown = isOpen ? others : others.slice(0, SHOWN)
            return (
              <div key={k} style={{ marginBottom: 6 }}>
                <div style={{ fontSize: '12px', color: 'var(--text-strong)', margin: '2px 0' }}>
                  {wording.charAt(0).toUpperCase() + wording.slice(1)}
                </div>
                <List maxHeight={isOpen ? 320 : undefined}>
                  {shown.map(end => {
                    const meshes = getEntityIdsByStructure(end.targetId)
                    const sources = [...end.sources].map(id => names[id] ?? id).join(' · ')
                    const levels = [...new Set(end.hits.map(h => h.statement.knowledgeLevel).filter(Boolean))].join(', ')
                    const refs = [...new Set(end.hits.map(h => h.statement.reference).filter(Boolean))]
                    return (
                      <ListItem
                        key={end.targetId}
                        title={labelOf(end.targetId) + (meshes.length ? '' : ' · not in the 3D model')}
                        subtitle={sources}
                        hint={[
                          `Said by: ${sources}`,
                          levels && `Kind: ${levels}`,
                          ...end.hits.map(h => `${h.statement.source}: ${h.statement.subject} ${h.statement.sourcePredicate} ${h.statement.object}`),
                          ...refs.map(r => `Ref: ${r}`)
                        ].filter(Boolean).join('\n')}
                        trailing={meshes.length ? <CornerUpRight size={12} /> : undefined}
                        onClick={() => {
                          if (meshes.length) selectEntity(meshes[0])
                          else setSelectedNodeId(end.targetId)
                        }}
                        onMouseEnter={() => hoverEntity(meshes[0] ?? null, meshes)}
                        onMouseLeave={() => hoverEntity(null)}
                      />
                    )
                  })}
                </List>
                {others.length > SHOWN && (
                  <button
                    type="button"
                    onClick={() => toggle(k)}
                    style={{ background: 'none', border: 'none', padding: '4px 0 0', cursor: 'pointer', color: 'var(--text-interactive)', fontSize: '12px' }}
                  >
                    {isOpen ? 'Show fewer' : `Show all ${others.length}`}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      ))}
      <Note>
        Each row is one sourced statement (or several sources saying the same). Shown as the sources
        state them; nothing is inferred across rows. Verb wording is hand-drafted and unreviewed.
      </Note>
    </div>
  )
}
