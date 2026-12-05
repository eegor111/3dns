import { create } from 'zustand'
import {
  getBaseId,
  getEntityIdsByStructure,
  getIdsWithPrefix,
  getSideOfId,
  perfSync,
  resolveEntityKey,
  trackTask,
  yieldToMain,
  useCrosswalkStore,
  useStore,
} from '@core/store'
import type {
  UberonArrangementId,
  UberonKeyEntry,
  UberonKeysPayload,
  UberonResolvedEntity,
  UberonStatement,
} from './types'

const KEYS_URL = `${import.meta.env.BASE_URL}data/uberon/keys.json`
const STATEMENTS_URL = `${import.meta.env.BASE_URL}data/uberon/statements.tsv`

const ARRANGEMENT_PREDICATES: Record<UberonArrangementId, string> = {
  parts: 'BFO:0000050',
  development: 'RO:0002202',
}

const SMALL_ROOT_THRESHOLD: Record<UberonArrangementId, number> = {
  parts: 5,
  development: 3,
}

const UBERON_ORGANISM_ID = 'UBERON:0000468'

/** Generic OWL upper classes skipped as `part_of` parents so organs don't collapse into abstract buckets. */
const UBERON_META_SKIP_PARENTS = new Set([
  'UBERON:0000465', // material anatomical entity
  'UBERON:0001062', // anatomical entity
  'UBERON:0000061', // anatomical structure
  'UBERON:0000467', // anatomical system
  'UBERON:0000475', // organism subdivision
  'UBERON:0010000', // multicellular anatomical structure
])

export interface UberonRootEntry {
  id: string
  descendantCount: number
}

interface ArrangementIndex {
  childrenMap: Map<string, readonly string[]>
  parentsMap: Map<string, readonly string[]>
  inheritedEdges: Set<string>
  roots: readonly UberonRootEntry[]
}

const keysMap = new Map<string, UberonKeyEntry>()
const outgoingBySubject = new Map<string, UberonStatement[]>()
const incomingByObject = new Map<string, UberonStatement[]>()
const arrangements: Record<UberonArrangementId, ArrangementIndex> = {
  parts: { childrenMap: new Map(), parentsMap: new Map(), inheritedEdges: new Set(), roots: [] },
  development: { childrenMap: new Map(), parentsMap: new Map(), inheritedEdges: new Set(), roots: [] },
}

let datasetMeta: { source: string; licence: string; version: string } = {
  source: 'Uber-anatomy ontology (UBERON)',
  licence: 'CC-BY-3.0',
  version: '',
}
let loadPromise: Promise<void> | null = null

export interface UberonState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  error: string | null
  revision: number
  dimUnmatched: boolean
  hideSmallRoots: boolean
  activeHighlightKey: string | null
  load: () => Promise<void>
  setDimUnmatched: (v: boolean) => void
  setHideSmallRoots: (v: boolean) => void
  setActiveHighlightKey: (key: string | null) => void
}

export const useUberonStore = create<UberonState>((set, get) => ({
  status: 'idle',
  error: null,
  revision: 0,
  dimUnmatched: true,
  hideSmallRoots: true,
  activeHighlightKey: null,
  load: async () => {
    const { status } = get()
    if (status === 'ready') return
    if (loadPromise) return loadPromise

    set({ status: 'loading', error: null })
    loadPromise = trackTask('uberon:load', 'Loading UBERON ontology', (async () => {
      try {
        void useCrosswalkStore.getState().load()
        const [keysRes, stmtRes] = await Promise.all([
          fetch(KEYS_URL),
          fetch(STATEMENTS_URL),
        ])
        if (!keysRes.ok) throw new Error(`keys.json HTTP ${keysRes.status}`)
        if (!stmtRes.ok) throw new Error(`statements.tsv HTTP ${stmtRes.status}`)

        const [keysPayload, stmtText] = await Promise.all([
          keysRes.json() as Promise<UberonKeysPayload>,
          stmtRes.text(),
        ])

        await buildIndexes(keysPayload, stmtText)
        set(s => ({
          status: 'ready',
          error: null,
          revision: s.revision + 1,
        }))
      } catch (err) {
        loadPromise = null
        set({
          status: 'error',
          error: err instanceof Error ? err.message : 'Failed to load UBERON dataset',
        })
      }
    })())
    return loadPromise
  },
  setDimUnmatched: (dimUnmatched) => set(s => ({ dimUnmatched, revision: s.revision + 1 })),
  setHideSmallRoots: (hideSmallRoots) => set(s => ({ hideSmallRoots, revision: s.revision + 1 })),
  setActiveHighlightKey: (activeHighlightKey) => set({ activeHighlightKey }),
}))

export function formatUberonLabel(id: string): string {
  const entry = keysMap.get(id)
  if (!entry?.en) return id
  return entry.en.charAt(0).toUpperCase() + entry.en.slice(1)
}

function buildArrangement(
  arrangementId: UberonArrangementId,
  predicateId: string,
  statements: UberonStatement[]
): ArrangementIndex {
  const skipMeta = arrangementId === 'parts'
  const directParents = new Map<string, Set<string>>()

  for (const st of statements) {
    if (st.predicate !== predicateId) continue
    const child = st.subject
    const parent = st.object
    if (!child || !parent || child === parent) continue
    if (skipMeta && UBERON_META_SKIP_PARENTS.has(parent)) continue

    let parents = directParents.get(child)
    if (!parents) {
      parents = new Set()
      directParents.set(child, parents)
    }
    parents.add(parent)
  }

  const childSets = new Map<string, Set<string>>()
  const parentSets = new Map<string, Set<string>>()
  const inheritedEdges = new Set<string>()
  const participatingNodes = new Set<string>()

  const addLink = (parent: string, child: string, inherited: boolean) => {
    participatingNodes.add(child)
    participatingNodes.add(parent)

    let children = childSets.get(parent)
    if (!children) {
      children = new Set()
      childSets.set(parent, children)
    }
    children.add(child)

    let parents = parentSets.get(child)
    if (!parents) {
      parents = new Set()
      parentSets.set(child, parents)
    }
    parents.add(parent)

    if (inherited) {
      inheritedEdges.add(`${parent}|${child}`)
    }
  }

  // 1. Add all direct 1-hop ontology edges
  for (const [child, parents] of directParents) {
    for (const parent of parents) {
      addLink(parent, child, false)
    }
  }

  // 2. Stitch `is_a` inheritance bridges (A is_a B + B rel C => A under C in Explorer)
  //    while keeping `statements.tsv` strictly 1-hop (ADR 0018).
  for (const [node, entry] of keysMap) {
    if (directParents.has(node)) continue
    if (!entry.isA || entry.isA.length === 0) continue

    let frontier = [...entry.isA]
    const seen = new Set<string>([node])
    const foundParents = new Set<string>()

    for (let depth = 0; depth < 4 && frontier.length > 0 && foundParents.size === 0; depth++) {
      const nextFrontier: string[] = []
      for (const sup of frontier) {
        if (seen.has(sup)) continue
        seen.add(sup)
        const supParents = directParents.get(sup)
        if (supParents && supParents.size > 0) {
          for (const p of supParents) {
            if (p !== node && !(skipMeta && UBERON_META_SKIP_PARENTS.has(p))) {
              foundParents.add(p)
            }
          }
        } else {
          const supIsA = keysMap.get(sup)?.isA
          if (supIsA) {
            for (const g of supIsA) {
              if (!seen.has(g)) nextFrontier.push(g)
            }
          }
        }
      }
      frontier = nextFrontier
    }

    for (const parent of foundParents) {
      addLink(parent, node, true)
    }
  }

  const byLabel = (a: string, b: string) =>
    formatUberonLabel(a).localeCompare(formatUberonLabel(b))

  const childrenMap = new Map<string, readonly string[]>()
  for (const [parent, children] of childSets) {
    childrenMap.set(parent, Object.freeze([...children].sort(byLabel)))
  }

  const parentsMap = new Map<string, readonly string[]>()
  for (const [child, parents] of parentSets) {
    parentsMap.set(child, Object.freeze([...parents].sort(byLabel)))
  }

  // Compute unique reachable descendants per root with active cycle guard.
  const collectDescendants = (start: string): number => {
    const visited = new Set<string>()
    const stack = [...(childrenMap.get(start) ?? [])]
    while (stack.length > 0) {
      const node = stack.pop()!
      if (node === start || visited.has(node)) continue
      visited.add(node)
      const kids = childrenMap.get(node)
      if (kids) {
        for (const k of kids) {
          if (!visited.has(k)) stack.push(k)
        }
      }
    }
    return visited.size
  }

  const roots: UberonRootEntry[] = []
  for (const node of participatingNodes) {
    if (!parentsMap.has(node) && (childrenMap.get(node)?.length ?? 0) > 0) {
      roots.push({ id: node, descendantCount: collectDescendants(node) })
    }
  }

  roots.sort((a, b) => {
    if (arrangementId === 'parts') {
      if (a.id === UBERON_ORGANISM_ID) return -1
      if (b.id === UBERON_ORGANISM_ID) return 1
    }
    return (
      b.descendantCount - a.descendantCount ||
      formatUberonLabel(a.id).localeCompare(formatUberonLabel(b.id))
    )
  })

  return { childrenMap, parentsMap, inheritedEdges, roots: Object.freeze(roots) }
}

/** Builds UBERON indexes in timed steps, yielding to the browser between them (labelled in the dev perf log) */
async function buildIndexes(payload: UberonKeysPayload, stmtText: string): Promise<void> {
  const step = async (label: string, fn: () => void) => {
    await yieldToMain()
    perfSync(`UBERON index: ${label}`, fn)
  }

  keysMap.clear()
  outgoingBySubject.clear()
  incomingByObject.clear()

  datasetMeta = {
    source: payload.source || 'Uber-anatomy ontology (UBERON)',
    licence: payload.licence || 'CC-BY-3.0',
    version: payload.version || '',
  }

  await step('keys', () => {
    for (const [id, entry] of Object.entries(payload.keys ?? {})) {
      keysMap.set(id, entry)
    }
  })

  const statements: UberonStatement[] = []
  await step('statements', () => {
  const lines = stmtText.split(/\r?\n/)
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]
    if (!line) continue
    const cols = line.split('\t')
    if (cols.length < 3) continue
    const st: UberonStatement = {
      subject: cols[0],
      predicate: cols[1],
      object: cols[2],
      sourcePredicate: cols[3] ?? cols[1],
      knowledgeLevel: cols[4] ?? '',
      source: cols[5] ?? 'uberon',
    }
    statements.push(st)

    let outList = outgoingBySubject.get(st.subject)
    if (!outList) {
      outList = []
      outgoingBySubject.set(st.subject, outList)
    }
    outList.push(st)

    let inList = incomingByObject.get(st.object)
    if (!inList) {
      inList = []
      incomingByObject.set(st.object, inList)
    }
    inList.push(st)
  }
  })

  await step('parts', () => {
    arrangements.parts = buildArrangement('parts', ARRANGEMENT_PREDICATES.parts, statements)
  })
  await step('development', () => {
    arrangements.development = buildArrangement('development', ARRANGEMENT_PREDICATES.development, statements)
  })
}

export function isUberonInheritedEdge(
  arrangementId: UberonArrangementId,
  parentId: string | null,
  childId: string
): boolean {
  if (!parentId) return false
  return arrangements[arrangementId].inheritedEdges.has(`${parentId}|${childId}`)
}

export function getUberonDatasetMeta() {
  return datasetMeta
}

export function getUberonEntry(uberonId: string): UberonKeyEntry | undefined {
  return keysMap.get(uberonId)
}

export function hasUberonKey(uberonId: string): boolean {
  return keysMap.has(uberonId)
}

export function getUberonArrangementRoots(
  arrangementId: UberonArrangementId,
  hideSmallRoots: boolean
): readonly UberonRootEntry[] {
  const roots = arrangements[arrangementId].roots
  if (!hideSmallRoots) return roots
  const threshold = SMALL_ROOT_THRESHOLD[arrangementId]
  return roots.filter(r => r.descendantCount >= threshold)
}

export function getUberonArrangementChildren(
  arrangementId: UberonArrangementId,
  parentId: string
): readonly string[] {
  return arrangements[arrangementId].childrenMap.get(parentId) ?? []
}

export function getUberonStatementsFor(uberonId: string): {
  outgoing: readonly UberonStatement[]
  incoming: readonly UberonStatement[]
} {
  return {
    outgoing: outgoingBySubject.get(uberonId) ?? [],
    incoming: incomingByObject.get(uberonId) ?? [],
  }
}

/** Walk upward along the primary part-of chain for Inspector breadcrumbs. */
export function getUberonPartsBreadcrumb(uberonId: string): { id: string; label: string }[] {
  const parentsMap = arrangements.parts.parentsMap
  const chain: { id: string; label: string }[] = []
  const seen = new Set<string>([uberonId])
  let current = uberonId

  for (let depth = 0; depth < 12; depth++) {
    const parents = parentsMap.get(current)
    if (!parents || parents.length === 0) break
    const next = parents[0]
    if (seen.has(next)) break
    seen.add(next)
    chain.unshift({ id: next, label: formatUberonLabel(next) })
    current = next
  }
  return chain
}

/**
 * Fast predicate check for Inspector card visibility. Uses `resolveUberonKeyForEntity`
 * once loaded, and checks direct `UBERON:` CURIEs / Core crosswalk before lazy load completes.
 */
export function hasUberonMatchForEntity(entityId: string | null | undefined): boolean {
  if (!entityId) return false
  if (useUberonStore.getState().status === 'ready') {
    return resolveUberonKeyForEntity(entityId) !== null
  }
  const resolved = resolveEntityKey(entityId) ?? entityId
  if (resolved.startsWith('UBERON:')) return true
  return getIdsWithPrefix(resolved, 'UBERON', { fallbackToBase: true }).length > 0
}

/**
 * Resolve any Core entityId (`mesh`, `TA98:...`, `FMA:...`, `UBERON:...\.[lr]`, etc.)
 * to an unsided UBERON CURIE present in `/data/uberon/keys.json`.
 */
export function resolveUberonKeyForEntity(
  entityId: string | null | undefined
): UberonResolvedEntity | null {
  if (!entityId) return null
  const resolved = resolveEntityKey(entityId) ?? entityId
  const side = getSideOfId(resolved)

  // 1. Direct UBERON CURIE (including .l/.r suffixed UBERON IDs)
  if (resolved.startsWith('UBERON:')) {
    const base = getBaseId(resolved) ?? resolved
    if (keysMap.has(base)) {
      return {
        uberonId: base,
        side,
        viaBase: base !== resolved,
      }
    }
  }

  // 2. Exact crosswalk match to UBERON
  for (const candidate of getIdsWithPrefix(resolved, 'UBERON')) {
    const base = getBaseId(candidate) ?? candidate
    if (keysMap.has(base)) {
      return {
        uberonId: base,
        side: getSideOfId(candidate) ?? side,
        viaBase: base !== candidate || side !== null,
      }
    }
  }

  // 3. Unsided base crosswalk fallback for lateralized selections
  for (const candidate of getIdsWithPrefix(resolved, 'UBERON', { fallbackToBase: true })) {
    const base = getBaseId(candidate) ?? candidate
    if (keysMap.has(base)) {
      return {
        uberonId: base,
        side,
        viaBase: true,
      }
    }
  }

  return null
}

/** Find matching 3D entity IDs for an UBERON ID, honoring left/right side when present. */
export function findUberonEntityIds(
  uberonId: string,
  side?: 'left' | 'right' | null
): string[] {
  const sidedQuery =
    side === 'left' ? `${uberonId}.l` : side === 'right' ? `${uberonId}.r` : uberonId
  const direct = getEntityIdsByStructure(sidedQuery, side ?? undefined)
  if (direct.length > 0) return direct
  return getEntityIdsByStructure(uberonId, side ?? undefined)
}

/** Toggle highlighting a group of UBERON IDs inside the 3D scene. */
export function toggleUberonHighlightGroup(
  groupKey: string,
  uberonIds: readonly string[],
  side?: 'left' | 'right' | null
): void {
  const { activeHighlightKey, setActiveHighlightKey } = useUberonStore.getState()
  if (activeHighlightKey === groupKey) {
    setActiveHighlightKey(null)
    useStore.getState().setMarkedEntityIds([])
    return
  }

  const matched = new Set<string>()
  for (const id of uberonIds) {
    for (const eid of findUberonEntityIds(id, side)) {
      matched.add(eid)
    }
  }
  if (matched.size === 0) return
  setActiveHighlightKey(groupKey)
  useStore.getState().setMarkedEntityIds([...matched])
}

/** Clear active UBERON 3D highlights on extension deactivate. */
export function clearUberonHighlight(): void {
  const { activeHighlightKey, setActiveHighlightKey } = useUberonStore.getState()
  if (activeHighlightKey !== null) {
    setActiveHighlightKey(null)
    useStore.getState().setMarkedEntityIds([])
  }
}
