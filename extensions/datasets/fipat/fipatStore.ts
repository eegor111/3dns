import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { getBaseId, getIdsWithPrefix, getSideOfId, invalidateEntityMetadata, resolveEntityKey } from '@core/store'
import type {
  AliasEntry,
  AliasesFile,
  FipatBreadcrumbItem,
  FipatResolvedRecord,
  IndexedTa2Node,
  IndexedTnaNode,
  Ta2Node,
  Ta2TreeFile,
  TnaNode,
  TnaTreeFile
} from './types'

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

const FIPAT_KEY_RE = /^(TNA|TA2):\d+(?:\.[lr])?$/

const ALIASES_URL = '/data/fipat/aliases.json'
const TNA_URL = '/data/fipat/tna_tree.json'
const TA2_URL = '/data/fipat/ta2_tree.json'

/** Format an official lowercase FIPAT English name for clean UI display (preserving acronyms/proper nouns). */
export function formatFipatLabel(en: string): string {
  if (!en) return en
  const first = en.charAt(0)
  if (first >= 'a' && first <= 'z') {
    return first.toUpperCase() + en.slice(1)
  }
  return en
}

/** Split an optional `.l` / `.r` lateralization suffix off a FIPAT key. */
export function parseSidedKey(rawId: string): { baseId: string; suffix: '.l' | '.r' | ''; side: 'left' | 'right' | null } {
  if (rawId.endsWith('.l')) {
    return { baseId: rawId.slice(0, -2), suffix: '.l', side: 'left' }
  }
  if (rawId.endsWith('.r')) {
    return { baseId: rawId.slice(0, -2), suffix: '.r', side: 'right' }
  }
  return { baseId: rawId, suffix: '', side: null }
}

/** True when `id` is a FIPAT canonical or alias key (`TNA:<uid>` or `TA2:<id>`, optional `.l`/`.r`). */
export function isFipatKey(id: string | null | undefined): id is string {
  return Boolean(id && FIPAT_KEY_RE.test(id))
}

/**
 * Resolve any selected entity ID (direct FIPAT key, 3D model entity ID, or native key
 * in another ontology such as `FMA:` / `UBERON:` / `wikidata:`) to its canonical FIPAT key,
 * preserving `.l` / `.r` lateralization via Core's crosswalk.
 */
export function resolveFipatKeyForEntity(entityId: string | null | undefined): string | null {
  const key = resolveEntityKey(entityId)
  if (!key) return null
  if (isFipatKey(key)) return key

  const exact = getIdsWithPrefix(key, 'TNA')[0] ?? getIdsWithPrefix(key, 'TA2')[0]
  if (exact && isFipatKey(exact)) return exact

  const baseId = getBaseId(key)
  if (!baseId) return null
  const baseMatch = getIdsWithPrefix(baseId, 'TNA')[0] ?? getIdsWithPrefix(baseId, 'TA2')[0]
  if (!baseMatch || !isFipatKey(baseMatch)) return null
  const side = getSideOfId(key)
  const { baseId: unsidedFipat } = parseSidedKey(baseMatch)
  return side === 'left' ? `${unsidedFipat}.l` : side === 'right' ? `${unsidedFipat}.r` : unsidedFipat
}

// ---------------------------------------------------------------------------
// Module-level O(1) lookup caches (kept outside Zustand state to keep React cheap)
// ---------------------------------------------------------------------------

let aliasMap = new Map<string, AliasEntry>()
let reverseAliasMap = new Map<string, { aliasId: string; match: string }[]>()

let tnaRootsCache: TnaNode[] = []
let tnaByUid = new Map<string, IndexedTnaNode>()
let tnaFileMeta: Pick<TnaTreeFile, 'source' | 'licence' | 'licenceUrl' | 'attribution' | 'version' | 'uidNote'> | null = null

let ta2RootsCache: Ta2Node[] = []
let ta2ById = new Map<string, IndexedTa2Node>()
let ta2NotesCache: Record<string, string> = {}
let ta2FileMeta: Pick<Ta2TreeFile, 'source' | 'licence' | 'licenceUrl' | 'attribution' | 'version'> | null = null

let aliasesPromise: Promise<void> | null = null
let tnaPromise: Promise<void> | null = null
let ta2Promise: Promise<void> | null = null

function indexTnaTree(roots: TnaNode[]): Map<string, IndexedTnaNode> {
  const map = new Map<string, IndexedTnaNode>()
  const walk = (nodes: TnaNode[], trail: FipatBreadcrumbItem[]) => {
    for (const node of nodes) {
      const existing = map.get(node.uid)
      // Prefer the primary non-crossRef, non-exemplar placement for Inspector breadcrumbs
      const betterPlacement =
        !existing ||
        (existing.node.crossRef && !node.crossRef) ||
        (existing.node.exemplar && !node.exemplar)
      if (betterPlacement) {
        map.set(node.uid, { node, breadcrumbs: trail, siblings: nodes })
      }
      if (node.children && node.children.length > 0) {
        walk(node.children, [...trail, { id: node.id, key: node.key, label: formatFipatLabel(node.en) }])
      }
    }
  }
  walk(roots, [])
  return map
}

function indexTa2Tree(roots: Ta2Node[]): Map<string, IndexedTa2Node> {
  const map = new Map<string, IndexedTa2Node>()
  const walk = (nodes: Ta2Node[], trail: FipatBreadcrumbItem[]) => {
    for (const node of nodes) {
      if (!map.has(node.id)) {
        map.set(node.id, { node, breadcrumbs: trail, siblings: nodes })
      }
      if (node.children && node.children.length > 0) {
        walk(node.children, [...trail, { id: node.id, key: node.key, label: formatFipatLabel(node.en) }])
      }
    }
  }
  walk(roots, [])
  return map
}

export function getTnaRoots(): TnaNode[] {
  return tnaRootsCache
}

export function getTa2Roots(): Ta2Node[] {
  return ta2RootsCache
}

export function getFipatMeta() {
  return { tna: tnaFileMeta, ta2: ta2FileMeta }
}

/** Resolve any FIPAT ID to its canonical key in O(1), preserving `.l` / `.r` side suffixes. */
export function canonicalizeFipatKey(rawId: string): string {
  const { baseId, suffix } = parseSidedKey(rawId)
  const hit = aliasMap.get(baseId)
  return (hit ? hit.canonical : baseId) + suffix
}

/** O(1) lookup returning both TNA and TA2 records (when crosswalked) for any FIPAT key. */
export function lookupFipatRecord(rawId: string): FipatResolvedRecord | null {
  if (!isFipatKey(rawId)) return null
  const { baseId, suffix, side } = parseSidedKey(rawId)
  const aliasHit = aliasMap.get(baseId)
  const canonicalBase = aliasHit ? aliasHit.canonical : baseId

  let tna: IndexedTnaNode | undefined
  let ta2: IndexedTa2Node | undefined
  let crosswalkMatch: string | undefined = aliasHit?.match

  if (canonicalBase.startsWith('TNA:')) {
    tna = tnaByUid.get(canonicalBase)
    const rev = reverseAliasMap.get(canonicalBase)
    if (rev) {
      for (const entry of rev) {
        const hit = ta2ById.get(entry.aliasId)
        if (hit) {
          ta2 = hit
          if (!crosswalkMatch) crosswalkMatch = entry.match
          break
        }
      }
    }
    if (!ta2 && baseId.startsWith('TA2:')) {
      ta2 = ta2ById.get(baseId)
    }
  } else if (canonicalBase.startsWith('TA2:')) {
    ta2 = ta2ById.get(canonicalBase)
    const rev = reverseAliasMap.get(canonicalBase)
    if (rev) {
      for (const entry of rev) {
        const hit = tnaByUid.get(entry.aliasId)
        if (hit) {
          tna = hit
          if (!crosswalkMatch) crosswalkMatch = entry.match
          break
        }
      }
    }
    if (!tna && baseId.startsWith('TNA:')) {
      tna = tnaByUid.get(baseId)
    }
  }

  if (!tna && !ta2) return null

  const notes: { number: number; text: string }[] = []
  if (ta2?.node.notes) {
    for (const num of ta2.node.notes) {
      const text = ta2NotesCache[String(num)]
      if (text) notes.push({ number: num, text })
    }
  }

  return {
    canonicalKey: canonicalBase + suffix,
    baseKey: canonicalBase,
    side,
    crosswalkMatch,
    tna,
    ta2,
    notes
  }
}

// ---------------------------------------------------------------------------
// Zustand store (lightweight status + filter preferences + revision counter)
// ---------------------------------------------------------------------------

interface FipatState {
  aliasesStatus: LoadStatus
  tnaStatus: LoadStatus
  ta2Status: LoadStatus
  revision: number
  /** Hide TNA cytology/cell-type rows in the TNA Explorer tree (data stays untouched in tna_tree.json) */
  hideCells: boolean
  /** Hide TA2's 95 general vocabulary terms (planes, directions, movements) in the TA2 Explorer tree */
  hideGeneralTerms: boolean
  /** Hide FIPAT items that currently have no linked 3D mesh */
  hideUnmatched: boolean
  /** Visually dim FIPAT items that currently have no linked 3D mesh */
  dimUnmatched: boolean
  setHideCells: (v: boolean) => void
  setHideGeneralTerms: (v: boolean) => void
  setHideUnmatched: (v: boolean) => void
  setDimUnmatched: (v: boolean) => void
  loadAliases: () => Promise<void>
  loadTna: () => Promise<void>
  loadTa2: () => Promise<void>
  loadAll: () => Promise<void>
}

export const useFipatStore = create<FipatState>()(
  persist(
    (set, get) => ({
      aliasesStatus: 'idle',
      tnaStatus: 'idle',
      ta2Status: 'idle',
      revision: 0,
      hideCells: true,
      hideGeneralTerms: false,
      hideUnmatched: false,
      dimUnmatched: false,

      setHideCells: (v) => set((s) => ({ hideCells: v, revision: s.revision + 1 })),
      setHideGeneralTerms: (v) => set((s) => ({ hideGeneralTerms: v, revision: s.revision + 1 })),
      setHideUnmatched: (v) => set((s) => ({ hideUnmatched: v, revision: s.revision + 1 })),
      setDimUnmatched: (v) => set((s) => ({ dimUnmatched: v, revision: s.revision + 1 })),

      loadAliases: async () => {
        if (get().aliasesStatus === 'ready') return
        if (aliasesPromise) return aliasesPromise
        set({ aliasesStatus: 'loading' })
        aliasesPromise = (async () => {
          try {
            const res = await fetch(ALIASES_URL)
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const data: AliasesFile = await res.json()
            const fwd = new Map<string, AliasEntry>()
            const rev = new Map<string, { aliasId: string; match: string }[]>()
            for (const [aliasId, entry] of Object.entries(data.aliases)) {
              fwd.set(aliasId, entry)
              const list = rev.get(entry.canonical)
              if (list) list.push({ aliasId, match: entry.match })
              else rev.set(entry.canonical, [{ aliasId, match: entry.match }])
            }
            aliasMap = fwd
            reverseAliasMap = rev
            set((s) => ({ aliasesStatus: 'ready', revision: s.revision + 1 }))
            invalidateEntityMetadata()
          } catch (err) {
            aliasesPromise = null
            console.error('[fipat] Failed to load aliases.json:', err)
            set({ aliasesStatus: 'error' })
          }
        })()
        return aliasesPromise
      },

      loadTna: async () => {
        if (get().tnaStatus === 'ready') return
        if (tnaPromise) return tnaPromise
        set({ tnaStatus: 'loading' })
        tnaPromise = (async () => {
          try {
            await get().loadAliases()
            const res = await fetch(TNA_URL)
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const data: TnaTreeFile = await res.json()
            tnaRootsCache = data.roots
            tnaByUid = indexTnaTree(data.roots)
            tnaFileMeta = {
              source: data.source,
              licence: data.licence,
              licenceUrl: data.licenceUrl,
              attribution: data.attribution,
              version: data.version,
              uidNote: data.uidNote
            }
            set((s) => ({ tnaStatus: 'ready', revision: s.revision + 1 }))
            invalidateEntityMetadata()
          } catch (err) {
            tnaPromise = null
            console.error('[fipat] Failed to load tna_tree.json:', err)
            set({ tnaStatus: 'error' })
          }
        })()
        return tnaPromise
      },

      loadTa2: async () => {
        if (get().ta2Status === 'ready') return
        if (ta2Promise) return ta2Promise
        set({ ta2Status: 'loading' })
        ta2Promise = (async () => {
          try {
            await get().loadAliases()
            const res = await fetch(TA2_URL)
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const data: Ta2TreeFile = await res.json()
            ta2RootsCache = data.roots
            ta2ById = indexTa2Tree(data.roots)
            ta2NotesCache = data.notes ?? {}
            ta2FileMeta = {
              source: data.source,
              licence: data.licence,
              licenceUrl: data.licenceUrl,
              attribution: data.attribution,
              version: data.version
            }
            set((s) => ({ ta2Status: 'ready', revision: s.revision + 1 }))
            invalidateEntityMetadata()
          } catch (err) {
            ta2Promise = null
            console.error('[fipat] Failed to load ta2_tree.json:', err)
            set({ ta2Status: 'error' })
          }
        })()
        return ta2Promise
      },

      loadAll: async () => {
        await Promise.all([get().loadTna(), get().loadTa2()])
      }
    }),
    {
      name: '3dns:fipat',
      partialize: (s) => ({
        hideCells: s.hideCells,
        hideGeneralTerms: s.hideGeneralTerms,
        hideUnmatched: s.hideUnmatched,
        dimUnmatched: s.dimUnmatched
      })
    }
  )
)
