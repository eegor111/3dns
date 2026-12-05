import { create } from 'zustand'
import type { ExtensionTreeItem } from '@core/types'
import { findNodeAndPath, getIdsWithPrefix, hierarchyData, resolveEntityKey, trackTask, useTopicRegistry } from '@core/store'

/**
 * Standalone Wikipedia dataset extension (CC BY-SA 4.0 texts, CC0-1.0 title links).
 * Reads only `public/data/wikipedia/{links.json, texts.json, sections.json}`, lazy-loaded on first use.
 * `links.json` is keyed by canonical FIPAT key or `wikidata:<QID>`.
 */

export interface WikipediaLink {
  title: string
  kind: 'article' | 'redirect' | 'section'
  section?: string
}

export interface WikipediaText {
  text: string
  pageid: number
  revid: number | null
  retrieved: string
}

/** One priority section (function / wiring / innervation) of an article; sub-headings are `=== X ===` lines. */
export interface WikipediaSection {
  heading: string
  group: 'function' | 'wiring' | 'innervation'
  text: string
}

/** Priority sections of one article, already ordered for its group (neuro: function first; body: innervation first). */
export interface WikipediaArticleSections {
  group: 'neuro' | 'body'
  pageid: number
  revid: number | null
  retrieved: string
  sections: WikipediaSection[]
}

interface WikipediaState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  links: Record<string, WikipediaLink>
  texts: Record<string, WikipediaText>
  sections: Record<string, WikipediaArticleSections>
  licence: { licence: string; url: string } | null
  load: () => Promise<void>
}

const FIPAT_KEY_RE = /^(TNA|TA2):\d+(?:\.[lr])?$/
const dataUrl = (path: string) => `${import.meta.env.BASE_URL}data/wikipedia/${path}`

let loadPromise: Promise<void> | null = null

/** Strip an optional `.l`/`.r` suffix from a key. */
function stripSideSuffix(key: string): string {
  return key.endsWith('.l') || key.endsWith('.r') ? key.slice(0, -2) : key
}

/**
 * Resolve the `links.json` key for a 3D entity ID, FIPAT key, or native ontology ID.
 * Prefers the key itself, then TNA/TA2 keys in its crosswalk cluster, then its Wikidata item
 * (`wikidata:<QID>`, for structures FIPAT does not list), taking the first that has a link.
 */
export function resolveWikipediaKey(entityId: string | null | undefined): string | undefined {
  const key = resolveEntityKey(entityId)
  if (!key) return undefined

  const candidates = [
    ...(FIPAT_KEY_RE.test(key) ? [key] : []),
    ...getIdsWithPrefix(key, 'TNA', { fallbackToBase: true }),
    ...getIdsWithPrefix(key, 'TA2', { fallbackToBase: true }),
    ...getIdsWithPrefix(key, 'wikidata', { fallbackToBase: true })
  ].map(stripSideSuffix)
  if (candidates.length === 0) return undefined

  const links = useWikipediaStore.getState().links
  return candidates.find(c => Object.prototype.hasOwnProperty.call(links, c)) ?? candidates[0]
}

export const useWikipediaStore = create<WikipediaState>((set, get) => ({
  status: 'idle',
  links: {},
  texts: {},
  sections: {},
  licence: null,
  load: async () => {
    if (get().status === 'ready') return
    if (loadPromise) return loadPromise
    set({ status: 'loading' })
    loadPromise = trackTask('wikipedia:load', 'Loading Wikipedia', (async () => {
      try {
        const json = (path: string) =>
          fetch(dataUrl(path)).then(r => (r.ok ? r.json() : Promise.reject(r.status)))
        const [linksDoc, textsDoc, sectionsDoc] = await Promise.all([
          json('links.json'),
          json('texts.json'),
          json('sections.json').catch(() => null)
        ])
        const links: Record<string, WikipediaLink> = linksDoc?.links ?? {}
        const texts: Record<string, WikipediaText> = textsDoc?.texts ?? {}
        const sections: Record<string, WikipediaArticleSections> = sectionsDoc?.sections ?? {}

        set({
          status: 'ready',
          links,
          texts,
          sections,
          licence: textsDoc?.licence_url
            ? { licence: 'CC BY-SA 4.0', url: textsDoc.licence_url }
            : { licence: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' }
        })

        const wikiSources = Object.entries(texts).map(([title, item]) => ({
          id: `wikipedia:${title}`,
          title,
          topics: [],
          url: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
          kind: 'wikipedia',
          excerpt: item.text ? item.text.slice(0, 200) : undefined
        }))
        useTopicRegistry.getState().registerSources(wikiSources, 'wikipedia')
      } catch (e) {
        loadPromise = null
        console.warn('[wikipedia] Failed to load data:', e)
        set({ status: 'error' })
      }
    })())
    return loadPromise
  }
}))

/**
 * For a 3D mesh without its own Wikipedia article: find the nearest ancestor group in the
 * loaded entity tree (below the body-system root) that has an article text.
 */
export function findGroupArticle(
  entityId: string | null,
  links: Record<string, WikipediaLink>,
  texts: Record<string, WikipediaText>
): { group: string; title: string; text: WikipediaText } | undefined {
  if (!entityId || FIPAT_KEY_RE.test(entityId)) return undefined
  const path = findNodeAndPath(hierarchyData, entityId)?.path ?? []
  const systemKey = path[1]?.structure as string | undefined
  for (let i = path.length - 1; i >= 2; i--) {
    const key = path[i].structure as string | undefined
    if (!key || key === systemKey) continue
    const link = links[key]
    if (link && link.kind !== 'section' && texts[link.title]) {
      return {
        group: (path[i].name as string) || link.title,
        title: link.title,
        text: texts[link.title]
      }
    }
  }
  return undefined
}

/** Alphabetical Explorer browse view of Wikipedia articles linked to FIPAT structures. */
export async function loadWikipediaTree(): Promise<ExtensionTreeItem[]> {
  await useWikipediaStore.getState().load()
  const { links } = useWikipediaStore.getState()
  const byTitle = new Map<string, { title: string; key: string; kind: WikipediaLink['kind'] }>()
  for (const [key, link] of Object.entries(links)) {
    const existing = byTitle.get(link.title)
    if (!existing || (existing.kind !== 'article' && link.kind === 'article')) {
      byTitle.set(link.title, { title: link.title, key, kind: link.kind })
    }
  }
  return Array.from(byTitle.values())
    .sort((a, b) => a.title.localeCompare(b.title))
    .map(item => ({
      id: `wikipedia:${item.title}`,
      label: item.title,
      key: item.key,
      kind: 'leaf'
    }))
}
