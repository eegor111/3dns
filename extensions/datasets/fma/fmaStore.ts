import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  getBaseId,
  getEntityIdsByStructure,
  getIdsWithPrefix,
  perfSync,
  resolveEntityKey,
  trackTask,
  useStore,
  yieldToMain
} from '@core/store'
import type {
  FmaArrangement,
  FmaKeyRecord,
  FmaKeysFile,
  FmaStatement,
  FmaTreeEdge
} from './types'

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

const FMA_KEY_RE = /^FMA:\d+$/
const ADULT_HUMAN_BODY_ID = 'FMA:20394'
const ORGAN_SYSTEM_ID = 'FMA:7149'
const ORGAN_SYSTEM_CLUSTER_ID = 'FMA:280613'
const SMALL_ROOT_MIN_SIZE = 5
/** FMA names sided classes "Left X" / "Right X", each `is_a` the unsided "X". */
const SIDE_PREFIX_RE = /^(left|right) /i

const dataUrl = (path: string) => `${import.meta.env.BASE_URL}data/fma/${path}`

// ---------------------------------------------------------------------------
// Module-level O(1) lookup indexes (outside Zustand state to keep React cheap)
// ---------------------------------------------------------------------------

const keysMap = new Map<string, FmaKeyRecord>()
const outgoingMap = new Map<string, FmaStatement[]>()
const incomingMap = new Map<string, FmaStatement[]>()

const arrangementChildren: Record<FmaArrangement, Map<string, FmaTreeEdge[]>> = {
  parts: new Map(),
  branches: new Map(),
  tributaries: new Map()
}

const partsParentsMap = new Map<string, { parentId: string; sourcePredicate: string }[]>()

const arrangementRoots: Record<FmaArrangement, string[]> = {
  parts: [],
  branches: [],
  tributaries: []
}

const arrangementSubtreeSize: Record<FmaArrangement, Map<string, number>> = {
  parts: new Map(),
  branches: new Map(),
  tributaries: new Map()
}

let fmaMeta: Pick<FmaKeysFile, 'source' | 'licence' | 'version'> = {
  source: 'Foundational Model of Anatomy (FMA), Structural Informatics Group, University of Washington',
  licence: 'CC-BY-4.0',
  version: '5.1.0'
}

let loadPromise: Promise<void> | null = null

function parseStatementsTsv(text: string): FmaStatement[] {
  const lines = text.split(/\r?\n/)
  const out: FmaStatement[] = []
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]
    if (!line) continue
    const cols = line.split('\t')
    if (cols.length < 6) continue
    out.push({
      subject: cols[0],
      predicate: cols[1],
      object: cols[2],
      sourcePredicate: cols[3],
      knowledgeLevel: cols[4],
      source: cols[5]
    })
  }
  return out
}

function addToBucket<T>(map: Map<string, T[]>, key: string, item: T): void {
  const existing = map.get(key)
  if (existing) existing.push(item)
  else map.set(key, [item])
}

/** Estimate unique reachable subtree size for root sorting (cycle-safe BFS). */
function computeReachableSize(
  rootId: string,
  childrenMap: Map<string, FmaTreeEdge[]>
): number {
  const seen = new Set<string>([rootId])
  const queue: string[] = [rootId]
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i]
    const kids = childrenMap.get(cur)
    if (!kids) continue
    for (const { childId } of kids) {
      if (!seen.has(childId)) {
        seen.add(childId)
        queue.push(childId)
      }
    }
  }
  return seen.size
}

function indexArrangement(
  kind: FmaArrangement,
  childrenMap: Map<string, FmaTreeEdge[]>,
  hasParent: Set<string>
): void {
  const roots: string[] = []
  const sizes = arrangementSubtreeSize[kind]
  sizes.clear()

  for (const parentId of childrenMap.keys()) {
    if (!hasParent.has(parentId)) {
      roots.push(parentId)
      sizes.set(parentId, computeReachableSize(parentId, childrenMap))
    }
  }

  roots.sort((a, b) => {
    if (kind === 'parts') {
      if (a === ADULT_HUMAN_BODY_ID) return -1
      if (b === ADULT_HUMAN_BODY_ID) return 1
    }
    const diff = (sizes.get(b) ?? 0) - (sizes.get(a) ?? 0)
    if (diff !== 0) return diff
    return getFmaLabel(a).localeCompare(getFmaLabel(b))
  })

  arrangementRoots[kind] = roots
}

/**
 * Stitch `is_a` inheritance bridges (A is_a B + B rel C => A under C in Explorer)
 * for nodes that lack a direct 1-hop parent in the arrangement, while keeping
 * `statements.tsv` strictly 1-hop (ADR 0018).
 */
function stitchIsABridges(
  directParents: Map<string, { parentId: string; sourcePredicate: string }[]>,
  childrenMap: Map<string, FmaTreeEdge[]>,
  hasParent: Set<string>,
  parentsOut?: Map<string, { parentId: string; sourcePredicate: string }[]>
): void {
  for (const [node, rec] of keysMap) {
    if (directParents.has(node)) continue
    if (!rec.isA || rec.isA.length === 0) continue

    let frontier = [...rec.isA]
    const seen = new Set<string>([node])
    const found = new Map<string, string>()

    for (let depth = 0; depth < 4 && frontier.length > 0 && found.size === 0; depth++) {
      const nextFrontier: string[] = []
      for (const sup of frontier) {
        if (seen.has(sup)) continue
        seen.add(sup)
        const supParents = directParents.get(sup)
        if (supParents && supParents.length > 0) {
          for (const { parentId, sourcePredicate } of supParents) {
            if (parentId !== node && !found.has(parentId)) {
              found.set(parentId, `${sourcePredicate}|is_a`)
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

    for (const [parentId, sourcePredicate] of found) {
      addToBucket(childrenMap, parentId, { childId: node, sourcePredicate })
      if (parentsOut) {
        addToBucket(parentsOut, node, { parentId, sourcePredicate })
      }
      hasParent.add(node)
    }
  }
}

/** True when an FMA class is the left or right version of something (laterality or "Left/Right " name). */
function isSidedClass(rec: FmaKeyRecord | undefined): boolean {
  return Boolean(rec && (rec.lat || SIDE_PREFIX_RE.test(rec.en)))
}

/** The unsided class a sided one belongs to ("Left upper limb" -> "Upper limb"); otherwise itself. */
function unsidedOf(fmaId: string): string {
  const rec = keysMap.get(fmaId)
  return isSidedClass(rec) && rec?.isA?.length ? rec.isA[0] : fmaId
}

/**
 * FMA places "Left upper limb" and "Right upper limb" in the body, but not the unsided "Upper limb",
 * which is the class most meshes link to. Put each unplaced unsided class under the (unsided)
 * parents of its left/right versions. Uses only FMA's own laterality and naming: no hand choices.
 * Repeats a few times, since lifting one level can unlock the next.
 */
function liftUnsidedClasses(
  directParents: Map<string, { parentId: string; sourcePredicate: string }[]>,
  childrenMap: Map<string, FmaTreeEdge[]>,
  hasParent: Set<string>,
  parentsOut: Map<string, { parentId: string; sourcePredicate: string }[]>
): void {
  const sidedVersions = new Map<string, string[]>()
  for (const [id, rec] of keysMap) {
    if (!isSidedClass(rec)) continue
    const unsidedName = rec.en.replace(SIDE_PREFIX_RE, '').toLowerCase()
    for (const sup of rec.isA ?? []) {
      if (rec.lat || keysMap.get(sup)?.en.toLowerCase() === unsidedName) {
        addToBucket(sidedVersions, sup, id)
      }
    }
  }

  for (let pass = 0; pass < 3; pass++) {
    for (const [unsided, versions] of sidedVersions) {
      if (hasParent.has(unsided)) continue
      const targets = new Map<string, string>()
      for (const v of versions) {
        for (const { parentId, sourcePredicate } of directParents.get(v) ?? []) {
          const p = unsidedOf(parentId)
          if (p !== unsided && !targets.has(p)) targets.set(p, `${sourcePredicate}|sides`)
        }
      }
      for (const [parentId, sourcePredicate] of targets) {
        addToBucket(childrenMap, parentId, { childId: unsided, sourcePredicate })
        addToBucket(parentsOut, unsided, { parentId, sourcePredicate })
        addToBucket(directParents, unsided, { parentId, sourcePredicate })
      }
      if (targets.size > 0) hasParent.add(unsided)
    }
  }
}

/**
 * Builds all FMA indexes in timed steps, yielding to the browser between them so the app never
 * freezes for the whole build (was ~0.6 s in one block). Steps are labelled in the dev perf log.
 */
async function buildIndexes(keysPayload: FmaKeysFile, statements: FmaStatement[]): Promise<void> {
  const step = async (label: string, fn: () => void) => {
    await yieldToMain()
    perfSync(`FMA index: ${label}`, fn)
  }

  await step('keys', () => {
    keysMap.clear()
    outgoingMap.clear()
    incomingMap.clear()
    arrangementChildren.parts.clear()
    arrangementChildren.branches.clear()
    arrangementChildren.tributaries.clear()
    partsParentsMap.clear()

    if (keysPayload.source || keysPayload.licence || keysPayload.version) {
      fmaMeta = {
        source: keysPayload.source || fmaMeta.source,
        licence: keysPayload.licence || fmaMeta.licence,
        version: keysPayload.version || fmaMeta.version
      }
    }

    for (const [id, rec] of Object.entries(keysPayload.keys ?? {})) {
      keysMap.set(id, rec)
    }
  })

  const partsHasParent = new Set<string>()
  const branchesHasParent = new Set<string>()
  const tributariesHasParent = new Set<string>()
  const directPartsParents = new Map<string, { parentId: string; sourcePredicate: string }[]>()
  const directBranchesParents = new Map<string, { parentId: string; sourcePredicate: string }[]>()
  const directTributariesParents = new Map<string, { parentId: string; sourcePredicate: string }[]>()

  await step('statements', () => {
    for (const stmt of statements) {
      addToBucket(outgoingMap, stmt.subject, stmt)
      addToBucket(incomingMap, stmt.object, stmt)

      if (stmt.predicate === 'BFO:0000050' || stmt.predicate === 'RO:0002350') {
        addToBucket(arrangementChildren.parts, stmt.object, {
          childId: stmt.subject,
          sourcePredicate: stmt.sourcePredicate
        })
        const pEntry = { parentId: stmt.object, sourcePredicate: stmt.sourcePredicate }
        addToBucket(partsParentsMap, stmt.subject, pEntry)
        addToBucket(directPartsParents, stmt.subject, pEntry)
        partsHasParent.add(stmt.subject)
      } else if (stmt.predicate === 'RO:0002380') {
        addToBucket(arrangementChildren.branches, stmt.object, {
          childId: stmt.subject,
          sourcePredicate: stmt.sourcePredicate
        })
        addToBucket(directBranchesParents, stmt.subject, {
          parentId: stmt.object,
          sourcePredicate: stmt.sourcePredicate
        })
        branchesHasParent.add(stmt.subject)
      } else if (stmt.predicate === 'RO:0002376') {
        addToBucket(arrangementChildren.tributaries, stmt.object, {
          childId: stmt.subject,
          sourcePredicate: stmt.sourcePredicate
        })
        addToBucket(directTributariesParents, stmt.subject, {
          parentId: stmt.object,
          sourcePredicate: stmt.sourcePredicate
        })
        tributariesHasParent.add(stmt.subject)
      }
    }

  })

  await step('stitch parts', () => stitchIsABridges(directPartsParents, arrangementChildren.parts, partsHasParent, partsParentsMap))
  await step('stitch branches', () => stitchIsABridges(directBranchesParents, arrangementChildren.branches, branchesHasParent))
  await step('stitch tributaries', () => stitchIsABridges(directTributariesParents, arrangementChildren.tributaries, tributariesHasParent))

  // FMA omits direct `part_of Adult human body` on several top-level `Organ system` (`FMA:7149`)
  // and `Organ system cluster` (`FMA:280613`, e.g. Genitourinary system) classes; attach unparented
  // ones under `Adult human body` (`FMA:20394`) so all organ systems browse together.
  await step('attach organ systems', () => {
    if (keysMap.has(ADULT_HUMAN_BODY_ID)) {
      for (const [node, rec] of keysMap) {
        if (partsHasParent.has(node) || node === ADULT_HUMAN_BODY_ID) continue
        if (rec.isA?.includes(ORGAN_SYSTEM_ID) || rec.isA?.includes(ORGAN_SYSTEM_CLUSTER_ID)) {
          const edgePred = 'systemic_part_of|is_a'
          addToBucket(arrangementChildren.parts, ADULT_HUMAN_BODY_ID, {
            childId: node,
            sourcePredicate: edgePred
          })
          addToBucket(partsParentsMap, node, {
            parentId: ADULT_HUMAN_BODY_ID,
            sourcePredicate: edgePred
          })
          partsHasParent.add(node)
        }
      }
    }

  })

  await step('lift unsided', () => liftUnsidedClasses(directPartsParents, arrangementChildren.parts, partsHasParent, partsParentsMap))

  await step('roots parts', () => indexArrangement('parts', arrangementChildren.parts, partsHasParent))
  await step('roots branches', () => indexArrangement('branches', arrangementChildren.branches, branchesHasParent))
  await step('roots tributaries', () => indexArrangement('tributaries', arrangementChildren.tributaries, tributariesHasParent))
}

// ---------------------------------------------------------------------------
// Store (primitives only — keeps React selectors fast and stable)
// ---------------------------------------------------------------------------

interface FmaState {
  status: LoadStatus
  revision: number
  dimUnmatched: boolean
  hideSmallRoots: boolean
  highlightedGroupKey: string | null

  load: () => Promise<void>
  setDimUnmatched: (v: boolean) => void
  setHideSmallRoots: (v: boolean) => void
  toggleHighlightGroup: (groupKey: string, fmaIds: string[]) => void
  clearHighlight: () => void
}

export const useFmaStore = create<FmaState>()(
  persist(
    (set, get) => ({
      status: 'idle',
      revision: 0,
      dimUnmatched: true,
      hideSmallRoots: true,
      highlightedGroupKey: null,

      load: async () => {
        if (get().status === 'ready') return
        if (loadPromise) return loadPromise
        set({ status: 'loading' })
        loadPromise = trackTask('fma:load', 'Loading FMA ontology', (async () => {
          try {
            const [keysRes, stmtRes] = await Promise.all([
              fetch(dataUrl('keys.json')),
              fetch(dataUrl('statements.tsv'))
            ])
            if (!keysRes.ok) throw new Error(`keys.json HTTP ${keysRes.status}`)
            if (!stmtRes.ok) throw new Error(`statements.tsv HTTP ${stmtRes.status}`)

            const [keysPayload, stmtText] = await Promise.all([
              keysRes.json() as Promise<FmaKeysFile>,
              stmtRes.text()
            ])
            const statements = perfSync('FMA parse statements.tsv', () => parseStatementsTsv(stmtText))
            await buildIndexes(keysPayload, statements)

            set(s => ({ status: 'ready', revision: s.revision + 1 }))
          } catch (err) {
            loadPromise = null
            console.warn('[fma] Failed to load FMA ontology data:', err)
            set({ status: 'error' })
          }
        })())
        return loadPromise
      },

      setDimUnmatched: (dimUnmatched) => set(s => ({ dimUnmatched, revision: s.revision + 1 })),
      setHideSmallRoots: (hideSmallRoots) => set(s => ({ hideSmallRoots, revision: s.revision + 1 })),

      toggleHighlightGroup: (groupKey, fmaIds) => {
        const current = get().highlightedGroupKey
        if (current === groupKey) {
          useStore.getState().setMarkedEntityIds([])
          set({ highlightedGroupKey: null })
          return
        }
        const meshSet = new Set<string>()
        for (const id of fmaIds) {
          for (const eid of getEntityIdsByStructure(id)) {
            meshSet.add(eid)
          }
        }
        useStore.getState().setMarkedEntityIds(Array.from(meshSet))
        set({ highlightedGroupKey: groupKey })
      },

      clearHighlight: () => {
        if (get().highlightedGroupKey !== null) {
          useStore.getState().setMarkedEntityIds([])
          set({ highlightedGroupKey: null })
        }
      }
    }),
    {
      name: '3dns:fma-settings',
      partialize: (s) => ({
        dimUnmatched: s.dimUnmatched,
        hideSmallRoots: s.hideSmallRoots
      })
    }
  )
)

export function clearFmaHighlight(): void {
  useFmaStore.getState().clearHighlight()
}

// ---------------------------------------------------------------------------
// Public O(1) read & resolution helpers
// ---------------------------------------------------------------------------

/** True when `id` is a native `FMA:<int>` identifier. */
export function isFmaKey(id: string | null | undefined): id is string {
  return Boolean(id && FMA_KEY_RE.test(id))
}

/**
 * Resolve any selected entity ID (3D mesh, FIPAT key, UBERON/Wikidata ID, or native FMA ID)
 * to its matched `FMA:<id>`, indicating whether it fell back to the unsided base structure.
 */
export function resolveFmaKeyForEntity(
  entityId: string | null | undefined
): { fmaId: string; viaBase: boolean } | null {
  const key = resolveEntityKey(entityId)
  if (!key) return null
  if (isFmaKey(key)) return { fmaId: key, viaBase: false }

  const exact = getIdsWithPrefix(key, 'FMA')[0]
  if (exact && isFmaKey(exact)) return { fmaId: exact, viaBase: false }

  const baseId = getBaseId(key)
  if (!baseId) return null
  const baseMatch = getIdsWithPrefix(baseId, 'FMA')[0]
  if (baseMatch && isFmaKey(baseMatch)) return { fmaId: baseMatch, viaBase: true }

  return null
}

export function getFmaMeta() {
  return fmaMeta
}

export function getFmaRecord(fmaId: string): FmaKeyRecord | undefined {
  return keysMap.get(fmaId)
}

export function getFmaLabel(fmaId: string): string {
  return keysMap.get(fmaId)?.en || fmaId
}

export function getFmaOutgoing(fmaId: string): readonly FmaStatement[] {
  return outgoingMap.get(fmaId) ?? []
}

export function getFmaIncoming(fmaId: string): readonly FmaStatement[] {
  return incomingMap.get(fmaId) ?? []
}

export function getArrangementRoots(kind: FmaArrangement, hideSmallRoots = false): readonly string[] {
  const roots = arrangementRoots[kind]
  if (kind !== 'parts' || !hideSmallRoots) return roots
  const sizes = arrangementSubtreeSize.parts
  return roots.filter(id => id === ADULT_HUMAN_BODY_ID || (sizes.get(id) ?? 0) >= SMALL_ROOT_MIN_SIZE)
}

export function getArrangementChildren(kind: FmaArrangement, parentId: string): readonly FmaTreeEdge[] {
  return arrangementChildren[kind].get(parentId) ?? []
}

export function getArrangementRootSize(kind: FmaArrangement, rootId: string): number {
  return arrangementSubtreeSize[kind].get(rootId) ?? 1
}

/** Build a cycle-safe ancestor trail up the FMA `part of` DAG for Inspector breadcrumbs. */
export function getPartsBreadcrumbs(fmaId: string, maxDepth = 16): { id: string; label: string }[] {
  const trail: { id: string; label: string }[] = []
  const visited = new Set<string>([fmaId])
  let cur = fmaId

  for (let i = 0; i < maxDepth; i++) {
    const parents = partsParentsMap.get(cur)
    if (!parents || parents.length === 0) break
    const preferred =
      parents.find(p => !visited.has(p.parentId) && p.sourcePredicate === 'regional_part_of') ??
      parents.find(p => !visited.has(p.parentId))
    if (!preferred) break
    visited.add(preferred.parentId)
    trail.unshift({ id: preferred.parentId, label: getFmaLabel(preferred.parentId) })
    cur = preferred.parentId
  }

  return trail
}
