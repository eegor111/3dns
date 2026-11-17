import { create } from 'zustand'
import { useTopicRegistry } from '../../store/topicRegistry'
import type { TopicTag } from '../../types/topic'

/**
 * Knowledge layer data (ADR 0003), loaded on first use, not at boot:
 * - structures.json: one row per structure (IDs, links, review status). CC0.
 * - text/wikipedia.json: Wikipedia lead sections keyed by article title. CC BY-SA 4.0.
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
      const [structures, wikipedia] = await Promise.all([
        fetch(dataUrl('structures.json')).then(r => (r.ok ? r.json() : Promise.reject(r.status))),
        // The text file is optional: links and IDs still work without it
        fetch(dataUrl('text/wikipedia.json')).then(r => (r.ok ? r.json() : null)).catch(() => null)
      ])

      const wikiTexts: Record<string, WikipediaText> = wikipedia?.texts ?? {}

      set({
        status: 'ready',
        structures: structures.structures ?? {},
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

      // Register topics and structure associations from structures.json
      const structRecords: Record<string, StructureRow> = structures.structures ?? {}
      for (const [key, row] of Object.entries(structRecords)) {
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
