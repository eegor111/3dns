import { create } from 'zustand'
import type { ExtensionTreeItem } from '@core/types'
import { getIdsWithPrefix, perfSync, resolveEntityKey, trackTask, useTopicRegistry } from '@core/store'

/**
 * Standalone Wikidata dataset extension (CC0-1.0).
 * Reads only `public/data/wikidata/structures.json`, lazy-loaded on first use.
 */

export interface WikidataEntry {
  name: string
  wikidata: string
  match: string
  review?: 'unreviewed' | 'approved' | 'rejected'
  ids?: { fma?: string; uberon?: string; ta98?: string; ta2?: string }
  description?: string
}

interface WikidataState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  structures: Record<string, WikidataEntry>
  load: () => Promise<void>
}

const FIPAT_KEY_RE = /^(TNA|TA2):\d+(?:\.[lr])?$/
const dataUrl = (path: string) => `${import.meta.env.BASE_URL}data/wikidata/${path}`

let loadPromise: Promise<void> | null = null

/** Format a lowercase FIPAT English label for clean UI display. */
function formatLabel(text: string): string {
  if (!text) return text
  const first = text.charAt(0)
  return first >= 'a' && first <= 'z' ? first.toUpperCase() + text.slice(1) : text
}

/** Strip an optional `.l`/`.r` suffix from a key. */
function stripSideSuffix(key: string): string {
  return key.endsWith('.l') || key.endsWith('.r') ? key.slice(0, -2) : key
}

/** Resolve an unsided canonical FIPAT key from a 3D entity ID, FIPAT key, or native ontology ID. */
export function resolveWikidataKey(entityId: string | null | undefined): string | undefined {
  const key = resolveEntityKey(entityId)
  if (!key) return undefined
  if (FIPAT_KEY_RE.test(key)) return stripSideSuffix(key)

  const candidates = [
    ...getIdsWithPrefix(key, 'TNA', { fallbackToBase: true }),
    ...getIdsWithPrefix(key, 'TA2', { fallbackToBase: true })
  ].map(stripSideSuffix)
  if (candidates.length === 0) return undefined

  const structures = useWikidataStore.getState().structures
  return candidates.find(c => Object.prototype.hasOwnProperty.call(structures, c)) ?? candidates[0]
}

export const useWikidataStore = create<WikidataState>((set, get) => ({
  status: 'idle',
  structures: {},
  load: async () => {
    if (get().status === 'ready') return
    if (loadPromise) return loadPromise
    set({ status: 'loading' })
    loadPromise = trackTask('wikidata:load', 'Loading Wikidata', (async () => {
      try {
        const res = await fetch(dataUrl('structures.json'))
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()
        const structures: Record<string, WikidataEntry> = data?.structures ?? {}
        set({ status: 'ready', structures })

        // Register Wikidata topic associations on canonical FIPAT keys, in one state update
        // (7k+ entries: registering one by one copied the whole table each time, ~6 s freeze)
        const groups = Object.entries(structures)
          .filter(([, entry]) => entry.wikidata)
          .map(([key, entry]) => ({
            topic: `wikidata:${entry.wikidata}`,
            entities: [{
              entityId: key,
              entityName: formatLabel(entry.name),
              why: entry.description || `Anatomical structure (${entry.wikidata})`,
              sourceTitles: ['Wikidata']
            }]
          }))
        perfSync('Wikidata register topics', () =>
          useTopicRegistry.getState().registerEntityAssociationsBatch(groups, 'wikidata'))
      } catch (e) {
        loadPromise = null
        console.warn('[wikidata] Failed to load structures.json:', e)
        set({ status: 'error' })
      }
    })())
    return loadPromise
  }
}))

/** Alphabetical Explorer browse view of FIPAT structures linked to Wikidata items. */
export async function loadWikidataTree(): Promise<ExtensionTreeItem[]> {
  await useWikidataStore.getState().load()
  const { structures } = useWikidataStore.getState()
  return Object.entries(structures)
    .map(([key, entry]) => ({
      id: `wikidata:${key}`,
      label: formatLabel(entry.name || key),
      key,
      kind: 'leaf' as const,
      hint: entry.description ? `${entry.wikidata} · ${entry.description}` : entry.wikidata
    }))
    .sort((a, b) => a.label.localeCompare(b.label))
}
