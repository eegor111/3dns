import { create } from 'zustand'
import type { ExtensionTreeItem } from '@core/types'
import { findNodeAndPath, getIdsWithPrefix, hierarchyData, resolveEntityKey, trackTask, useTopicRegistry } from '@core/store'

/**
 * Standalone Wikipedia dataset extension (CC BY-SA 4.0 texts, CC0-1.0 title links).
 * Reads `public/data/wikipedia/{links.json, articles.json}` on first use, then one
 * `articles/<pageid>.json` per article when it is opened (lead, priority sections, term mentions).
 * `links.json` is keyed by canonical FIPAT key or `wikidata:<QID>`.
 */

export interface WikipediaLink {
  title: string
  kind: 'article' | 'redirect' | 'section'
  section?: string
}

/** A structure or substance named in a text, by character offsets into that text (unchecked matches). */
export interface WikipediaMention {
  start: number
  end: number
  key?: string
  substance?: string
  how: string
}

/** Index entry: which file holds the article, plus a short lead excerpt for search. */
export interface WikipediaArticleMeta {
  id: number
  excerpt?: string
}

/** One priority section (function / wiring / innervation) of an article; sub-headings are `=== X ===` lines. */
export interface WikipediaSection {
  heading: string
  group: 'function' | 'wiring' | 'innervation'
  text: string
  mentions: WikipediaMention[]
}

/** One packed article file: lead text and priority sections (already ordered for its group), each with mentions. */
export interface WikipediaArticle {
  title: string
  pageid: number
  revid?: number | null
  retrieved?: string
  text?: string
  mentions?: WikipediaMention[]
  group?: 'neuro' | 'body'
  sectionsRevid?: number | null
  sections?: WikipediaSection[]
}

type ArticleEntry = WikipediaArticle | 'loading' | 'error'

interface WikipediaState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  links: Record<string, WikipediaLink>
  /** Article index by title (articles.json). */
  articles: Record<string, WikipediaArticleMeta>
  /** Opened articles by title. */
  loaded: Record<string, ArticleEntry>
  licence: { licence: string; url: string } | null
  load: () => Promise<void>
  loadArticle: (title: string) => Promise<void>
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
  articles: {},
  loaded: {},
  licence: null,
  load: async () => {
    if (get().status === 'ready') return
    if (loadPromise) return loadPromise
    set({ status: 'loading' })
    loadPromise = trackTask('wikipedia:load', 'Loading Wikipedia', (async () => {
      try {
        const json = (path: string) =>
          fetch(dataUrl(path)).then(r => (r.ok ? r.json() : Promise.reject(r.status)))
        const [linksDoc, indexDoc] = await Promise.all([json('links.json'), json('articles.json')])
        const links: Record<string, WikipediaLink> = linksDoc?.links ?? {}
        const articles: Record<string, WikipediaArticleMeta> = indexDoc?.articles ?? {}

        set({
          status: 'ready',
          links,
          articles,
          licence: {
            licence: 'CC BY-SA 4.0',
            url: indexDoc?.licence_url ?? 'https://creativecommons.org/licenses/by-sa/4.0/'
          }
        })

        const wikiSources = Object.entries(articles).map(([title, item]) => ({
          id: `wikipedia:${title}`,
          title,
          topics: [],
          url: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
          kind: 'wikipedia',
          excerpt: item.excerpt
        }))
        useTopicRegistry.getState().registerSources(wikiSources, 'wikipedia')
      } catch (e) {
        loadPromise = null
        console.warn('[wikipedia] Failed to load data:', e)
        set({ status: 'error' })
      }
    })())
    return loadPromise
  },
  loadArticle: async (title: string) => {
    const meta = get().articles[title]
    if (!meta || get().loaded[title]) return
    set(s => ({ loaded: { ...s.loaded, [title]: 'loading' } }))
    try {
      const r = await fetch(dataUrl(`articles/${meta.id}.json`))
      if (!r.ok) throw new Error(String(r.status))
      const article = (await r.json()) as WikipediaArticle
      set(s => ({ loaded: { ...s.loaded, [title]: article } }))
    } catch (e) {
      console.warn(`[wikipedia] Failed to load article "${title}":`, e)
      set(s => ({ loaded: { ...s.loaded, [title]: 'error' } }))
    }
  }
}))

/**
 * For a 3D mesh without its own Wikipedia article: find the nearest ancestor group in the
 * loaded entity tree (below the body-system root) that has a saved article.
 */
export function findGroupArticle(
  entityId: string | null,
  links: Record<string, WikipediaLink>,
  articles: Record<string, WikipediaArticleMeta>
): { group: string; title: string } | undefined {
  if (!entityId || FIPAT_KEY_RE.test(entityId)) return undefined
  const path = findNodeAndPath(hierarchyData, entityId)?.path ?? []
  const systemKey = path[1]?.structure as string | undefined
  for (let i = path.length - 1; i >= 2; i--) {
    const key = path[i].structure as string | undefined
    if (!key || key === systemKey) continue
    const link = links[key]
    if (link && link.kind !== 'section' && articles[link.title]) {
      return { group: (path[i].name as string) || link.title, title: link.title }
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
