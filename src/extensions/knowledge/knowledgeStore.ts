import { create } from 'zustand'
import { useTopicRegistry } from '../../store/topicRegistry'
import type { TopicTag } from '../../types/topic'
import { hierarchyData } from '../../store/entityRegistry'
import { findNodeAndPath } from '../../utils/treeUtils'

/**
 * Knowledge layer data, loaded on first use, not at boot. Each file comes from one bundle
 * (scripts in bundles/<name>/); they are combined here, on screen, through structure keys:
 * - keys/structures.json: key -> name (pipeline/keys.py). CC0.
 * - wikidata/structures.json: key -> Wikidata item, anatomy IDs, short description. CC0.
 * - wikipedia/links.json: key -> Wikipedia article (article / redirect / section). CC0.
 * - wikipedia/texts.json: Wikipedia lead sections keyed by article title. CC BY-SA 4.0.
 */

export interface StructureRow {
  name: string
  added?: string
  review?: 'unreviewed' | 'approved' | 'rejected'
  match?: string
  wikidata?: string
  ids?: { fma?: string; uberon?: string; ta98?: string; ta2?: string }
  description?: string
  wikipedia?: { title: string; kind: 'article' | 'redirect' | 'section'; section?: string }
  alternatives?: string[]
}

export interface WikipediaText {
  text: string
  pageid: number
  revid: number | null
  retrieved: string
  wikidata?: string
  topics?: (TopicTag | string)[]
}

interface KnowledgeState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  structures: Record<string, StructureRow>
  wikipedia: Record<string, WikipediaText>
  wikipediaLicence: { licence: string; url: string } | null
  load: () => Promise<void>
}

const dataUrl = (path: string) => `${import.meta.env.BASE_URL}data/${path}`

export const useKnowledgeStore = create<KnowledgeState>((set, get) => ({
  status: 'idle',
  structures: {},
  wikipedia: {},
  wikipediaLicence: null,
  load: async () => {
    if (get().status !== 'idle') return
    set({ status: 'loading' })
    try {
      const json = (path: string) => fetch(dataUrl(path)).then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      // Only the key list is required; each source file is optional, so a build without
      // the Wikidata or Wikipedia bundle still shows what it has.
      const optional = (path: string) => json(path).catch(() => null)
      const [keyList, wikidata, wikiLinks, wikipedia] = await Promise.all([
        json('keys/structures.json'),
        optional('wikidata/structures.json'),
        optional('wikipedia/links.json'),
        optional('wikipedia/texts.json')
      ])

      const wikiTexts: Record<string, WikipediaText> = wikipedia?.texts ?? {}
      const rows: Record<string, StructureRow> = {}
      for (const [key, entry] of Object.entries<{ name: string; status: string }>(keyList.keys ?? {})) {
        if (entry.status !== 'active') continue
        const wd = wikidata?.structures?.[key]
        const wiki = wikiLinks?.links?.[key]
        rows[key] = {
          name: entry.name,
          review: 'unreviewed',
          match: wd?.match ?? (wiki ? `wikipedia-${wiki.kind}` : 'none'),
          ...(wd && { wikidata: wd.wikidata, ids: wd.ids, description: wd.description }),
          ...(wiki && { wikipedia: wiki })
        }
      }

      set({
        status: 'ready',
        structures: rows,
        wikipedia: wikiTexts,
        wikipediaLicence: wikipedia ? { licence: 'CC BY-SA 4.0', url: wikipedia.licence_url } : null
      })

      // Register Wikipedia articles as topic-tagged sources into the global TopicRegistry
      const wikiSources = Object.entries(wikiTexts).map(([title, item]) => ({
        id: `wikipedia:${title}`,
        title,
        wikidata: item.wikidata,
        topics: item.wikidata ? [`wikidata:${item.wikidata}`] : [],
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
        kind: 'wikipedia',
        excerpt: item.text ? item.text.slice(0, 200) : undefined
      }))
      useTopicRegistry.getState().registerSources(wikiSources, 'knowledge')

      // Register topics and structure associations
      for (const [key, row] of Object.entries(rows)) {
        if (!row.wikidata) continue
        const topicId = `wikidata:${row.wikidata}`
        useTopicRegistry.getState().registerEntityAssociations(
          topicId,
          [
            {
              entityId: key,
              entityName: row.name,
              why: row.description || `Anatomical structure matching topic (${row.wikidata})`,
              sourceTitles: row.wikipedia ? [`Wikipedia: ${row.wikipedia.title}`] : ['Wikidata']
            }
          ],
          'knowledge'
        )
      }
    } catch (e) {
      console.warn('Knowledge data failed to load:', e)
      set({ status: 'error' })
    }
  }
}))

/**
 * For a structure without a Wikipedia text of its own: the nearest group above it (in the
 * Z-Anatomy tree) that has one, below the body-system level. Its text is about the group, so
 * the card labels it that way.
 * Section links don't count: a broader article's lead is not about the section.
 */
export function findGroupArticle(
  entityId: string | null,
  structures: Record<string, StructureRow>,
  wikipedia: Record<string, WikipediaText>
): { group: string; title: string; text: WikipediaText } | undefined {
  if (!entityId) return undefined
  const path = findNodeAndPath(hierarchyData, entityId)?.path ?? []
  // path[0] is the dataset root, path[1] a whole body system ("Muscular system"): too broad to
  // stand in for one structure, so stop below it (some systems repeat their own name one level down).
  const systemKey = path[1]?.structure as string | undefined
  for (let i = path.length - 1; i >= 2; i--) { // nearest first
    const key = path[i].structure as string | undefined
    if (!key || key === systemKey) continue
    const link = structures[key]?.wikipedia
    if (link && link.kind !== 'section' && wikipedia[link.title]) {
      return { group: structures[key]?.name ?? (path[i].name as string), title: link.title, text: wikipedia[link.title] }
    }
  }
  return undefined
}
