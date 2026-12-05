import { create } from 'zustand'
import { perfRecord } from '../utils/perfLog'
import { trackTask } from './taskRegistry'

/**
 * Domain-blind runtime identity crosswalk registry (ADR 0020).
 *
 * Maps any native key (`PREFIX:id`, plus `.l`/`.r` sided keys) to its exact-equivalence
 * cluster, optional unsided base key (`sidedBase`), and non-exact related neighbours
 * (`close`, `broader`, `narrower`, `ambiguous`, `conflict`).
 *
 * Loaded lazily once from `public/data/crosswalk/crosswalk.json`; gracefully degrades
 * to identity lookups when the file is absent.
 */

export type CrosswalkSide = 'left' | 'right'

export interface RelatedIdEntry {
  id: string
  grade: string
  source: string
}

interface CrosswalkFilePayload {
  clusters?: string[][]
  sidedBase?: Record<string, [string, 'l' | 'r']>
  related?: Record<string, [string, string, string][]>
}

interface CrosswalkState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  revision: number
  load: () => Promise<void>
}

const DATA_URL = `${import.meta.env.BASE_URL}data/crosswalk/crosswalk.json`

// Module-level O(1) lookup structures kept outside Zustand state for cheap, stable reads.
const idToCluster = new Map<string, readonly string[]>()
const sidedBaseMap = new Map<string, { baseId: string; side: CrosswalkSide }>()
const relatedMap = new Map<string, readonly RelatedIdEntry[]>()

let loadPromise: Promise<void> | null = null

export const useCrosswalkStore = create<CrosswalkState>((set, get) => ({
  status: 'idle',
  revision: 0,
  load: async () => {
    if (get().status === 'ready') return
    if (loadPromise) return loadPromise
    set({ status: 'loading' })
    loadPromise = trackTask('core:crosswalk', 'Loading identity crosswalk', (async () => {
      try {
        const res = await fetch(DATA_URL)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = (await res.json()) as CrosswalkFilePayload
        const buildStart = performance.now()

        idToCluster.clear()
        for (const cluster of data.clusters ?? []) {
          if (!Array.isArray(cluster) || cluster.length === 0) continue
          const frozen = Object.freeze([...cluster])
          for (const id of frozen) {
            idToCluster.set(id, frozen)
          }
        }

        sidedBaseMap.clear()
        for (const [id, entry] of Object.entries(data.sidedBase ?? {})) {
          if (!Array.isArray(entry) || entry.length < 2) continue
          const [baseId, sideCode] = entry
          if (baseId && (sideCode === 'l' || sideCode === 'r')) {
            sidedBaseMap.set(id, {
              baseId,
              side: sideCode === 'l' ? 'left' : 'right'
            })
          }
        }

        relatedMap.clear()
        for (const [id, entries] of Object.entries(data.related ?? {})) {
          if (!Array.isArray(entries)) continue
          relatedMap.set(
            id,
            Object.freeze(
              entries.map(([otherId, grade, source]) => ({
                id: otherId,
                grade,
                source
              }))
            )
          )
        }

        perfRecord('crosswalk build maps', buildStart)
        set(s => ({ status: 'ready', revision: s.revision + 1 }))
      } catch (err) {
        loadPromise = null
        console.warn('[crosswalk] Crosswalk unavailable, using direct key lookups:', err)
        set({ status: 'error' })
      }
    })())
    return loadPromise
  }
}))

/** Return `'left' | 'right' | null` for a `.l`/`.r` suffixed key or explicit sided ID. */
export function getSideOfId(id: string | null | undefined): CrosswalkSide | null {
  if (!id) return null
  if (id.endsWith('.l')) return 'left'
  if (id.endsWith('.r')) return 'right'
  return sidedBaseMap.get(id)?.side ?? null
}

/** Return the unsided base ID if `id` is sided (either via `.l`/`.r` or `sidedBase`), else `null`. */
export function getBaseId(id: string | null | undefined): string | null {
  if (!id) return null
  if (id.endsWith('.l') || id.endsWith('.r')) return id.slice(0, -2)
  return sidedBaseMap.get(id)?.baseId ?? null
}

/**
 * Return all exact-equivalent IDs in `id`'s cluster (always including `id` itself).
 * Never invents unverified `.l`/`.r` suffixes on arbitrary prefixes.
 */
export function getEquivalentIds(id: string): readonly string[] {
  if (!id) return []
  return idToCluster.get(id) ?? [id]
}

/**
 * Find exact-equivalent IDs starting with `${prefix}:`.
 * When `fallbackToBase` is true and no exact match carries that prefix, checks `getBaseId(id)`
 * so general unsided records (articles, descriptions) can still attach to a sided selection.
 */
export function getIdsWithPrefix(
  id: string | null | undefined,
  prefix: string,
  opts?: { fallbackToBase?: boolean }
): string[] {
  if (!id || !prefix) return []
  const needle = `${prefix}:`
  const direct = getEquivalentIds(id).filter(eq => eq.startsWith(needle))
  if (direct.length > 0 || !opts?.fallbackToBase) return direct

  const baseId = getBaseId(id)
  if (!baseId) return []
  return getEquivalentIds(baseId).filter(eq => eq.startsWith(needle))
}

/** Return non-exact (`close`, `broader`, `narrower`, `ambiguous`, `conflict`) neighbours for `id`. */
export function getRelatedIds(id: string | null | undefined): readonly RelatedIdEntry[] {
  if (!id) return []
  return relatedMap.get(id) ?? []
}
