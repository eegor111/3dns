/**
 * OpenStax extension bundle — CC-BY-NC-SA-4.0
 * Adapts openstax/osbooks-anatomy-physiology (public/data/text/openstax/).
 */
import { create } from 'zustand'
import type { ExtensionTreeItem } from '../../types/engine'
import type { ReviewFlag } from '../../types/flag'
import type { TopicTaggedSource } from '../../types/topic'
import { useFlagRegistry } from '../../store/flagRegistry'
import { useTopicRegistry } from '../../store/topicRegistry'
import {
  buildStructureMatchesIndex,
  buildSubstanceMatchesIndex,
  buildTopicMatchesIndex,
  getStructureKeyForEntity,
  refForMention
} from './openstaxLinks'
import { buildNormalizedIndex, type NormalizedOpenStaxIndexEntry } from './openstaxSearch'
import type {
  OpenStaxIndexEntry,
  OpenStaxIndexFile,
  OpenStaxLinksFile,
  OpenStaxMention,
  OpenStaxPassBProvenance,
  OpenStaxSection,
  OpenStaxSectionMatch,
  OpenStaxToc,
  OpenStaxTocSection
} from './types'

const dataUrl = (path: string) => `${import.meta.env.BASE_URL}data/${path}`

export interface ParsedOpenStaxRef {
  sectionId: string
  anchor?: string
  query?: string
}

export interface OpenStaxJumpTarget {
  sectionId: string
  anchor?: string
  query?: string
  nonce: number
}

export function parseOpenStaxRef(rawRef: string): ParsedOpenStaxRef | null {
  const trimmed = rawRef.trim()
  if (!trimmed) return null

  const [beforeQuery, queryStr] = trimmed.split('?', 2)
  const [sectionPart, anchorPart] = beforeQuery.split('#', 2)
  const sectionId = sectionPart.trim()
  if (!sectionId) return null

  let query: string | undefined
  if (queryStr) {
    const params = new URLSearchParams(queryStr)
    const q = params.get('q')?.trim()
    if (q) query = q
  }

  return {
    sectionId,
    anchor: anchorPart?.trim() || undefined,
    query
  }
}

export function flattenTocSections(toc: OpenStaxToc | null): OpenStaxTocSection[] {
  if (!toc) return []
  const out: OpenStaxTocSection[] = [...toc.preface]
  for (const unit of toc.units) {
    for (const chapter of unit.chapters) {
      out.push(...chapter.sections)
    }
  }
  return out
}

function buildTocTreeItems(toc: OpenStaxToc): ExtensionTreeItem[] {
  const items: ExtensionTreeItem[] = []

  for (const sec of toc.preface) {
    items.push({
      id: `openstax:${sec.id}`,
      label: sec.title,
      open: { panel: 'openstax', ref: sec.id }
    })
  }

  for (const unit of toc.units) {
    const chapterItems: ExtensionTreeItem[] = unit.chapters.map((chapter) => ({
      id: `openstax:ch-${chapter.number}`,
      label: `${chapter.number}. ${chapter.title}`,
      children: chapter.sections.map((sec) => ({
        id: `openstax:${sec.id}`,
        label: `${sec.number} ${sec.title}`,
        open: { panel: 'openstax', ref: sec.id }
      }))
    }))

    items.push({
      id: `openstax:unit-${unit.number}`,
      label: `Unit ${unit.number}: ${unit.title}`,
      children: chapterItems
    })
  }

  return items
}

export interface OpenStaxLinksMeta {
  licence: string
  licenceName: string
  licenceUrl: string
  attribution: string
  bookUrl?: string
  repo?: string
  repoUrl?: string
  passB?: OpenStaxPassBProvenance
}

interface OpenStaxState {
  tocStatus: 'idle' | 'loading' | 'ready' | 'error'
  toc: OpenStaxToc | null
  tocError: string | null
  linksStatus: 'idle' | 'loading' | 'ready' | 'error'
  linksError: string | null
  linksMeta: OpenStaxLinksMeta | null
  sectionMentionsById: Record<string, OpenStaxMention[]>
  matchesByKey: Record<string, OpenStaxSectionMatch[]>
  matchesBySubstance: Record<string, OpenStaxSectionMatch[]>
  matchesByTopic: Record<string, OpenStaxSectionMatch[]>
  indexStatus: 'idle' | 'loading' | 'ready' | 'error'
  indexError: string | null
  indexTerms: Record<string, OpenStaxIndexEntry>
  normalizedIndex: NormalizedOpenStaxIndexEntry[]
  sectionsById: Record<string, OpenStaxSection>
  loadingSectionIds: Record<string, boolean>
  sectionErrors: Record<string, string>
  activeSectionId: string | null
  pendingJump: OpenStaxJumpTarget | null

  loadToc: () => Promise<OpenStaxToc | null>
  loadTocTree: () => Promise<ExtensionTreeItem[]>
  loadLinks: () => Promise<void>
  loadIndex: () => Promise<void>
  loadSection: (sectionId: string) => Promise<OpenStaxSection | null>
  openSection: (sectionId: string, target?: { anchor?: string; query?: string }) => Promise<OpenStaxSection | null>
  openRef: (rawRef: string) => Promise<OpenStaxSection | null>
  getSectionsForKey: (structureKey: string) => OpenStaxSectionMatch[]
  getSectionsForSubstance: (substanceKey: string) => OpenStaxSectionMatch[]
  getSectionsForTopic: (topicId: string) => OpenStaxSectionMatch[]
  clearJump: () => void
}

let tocInFlight: Promise<OpenStaxToc | null> | null = null
let linksInFlight: Promise<void> | null = null
let indexInFlight: Promise<void> | null = null
const sectionInFlight = new Map<string, Promise<OpenStaxSection | null>>()
let jumpCounter = 0

export const useOpenStaxStore = create<OpenStaxState>((set, get) => ({
  tocStatus: 'idle',
  toc: null,
  tocError: null,
  linksStatus: 'idle',
  linksError: null,
  linksMeta: null,
  sectionMentionsById: {},
  matchesByKey: {},
  matchesBySubstance: {},
  matchesByTopic: {},
  indexStatus: 'idle',
  indexError: null,
  indexTerms: {},
  normalizedIndex: [],
  sectionsById: {},
  loadingSectionIds: {},
  sectionErrors: {},
  activeSectionId: null,
  pendingJump: null,

  loadToc: async () => {
    const existing = get().toc
    if (existing) return existing
    if (tocInFlight) return tocInFlight

    set({ tocStatus: 'loading', tocError: null })
    tocInFlight = fetch(dataUrl('text/openstax/toc.json'))
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const toc = (await res.json()) as OpenStaxToc
        set({ tocStatus: 'ready', toc, tocError: null })
        return toc
      })
      .catch((err) => {
        const message = err instanceof Error ? err.message : 'Failed to load table of contents'
        set({ tocStatus: 'error', tocError: message })
        return null
      })
      .finally(() => {
        tocInFlight = null
      })

    return tocInFlight
  },

  loadTocTree: async () => {
    const toc = await get().loadToc()
    if (!toc) {
      throw new Error(get().tocError || 'Could not load OpenStax table of contents')
    }
    return buildTocTreeItems(toc)
  },

  loadLinks: async () => {
    if (get().linksStatus === 'ready') return
    if (linksInFlight) return linksInFlight

    set({ linksStatus: 'loading', linksError: null })
    linksInFlight = fetch(dataUrl('text/openstax/links.json'))
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = (await res.json()) as OpenStaxLinksFile
        const matchesByKey = buildStructureMatchesIndex(data)
        const matchesBySubstance = buildSubstanceMatchesIndex(data)
        const matchesByTopic = buildTopicMatchesIndex(data)
        set({
          linksStatus: 'ready',
          linksError: null,
          linksMeta: {
            licence: data.licence,
            licenceName: data.licenceName,
            licenceUrl: data.licenceUrl,
            attribution: data.attribution,
            bookUrl: data.bookUrl,
            repo: data.repo,
            repoUrl: data.repoUrl,
            passB: data.passB
          },
          sectionMentionsById: data.sections ?? {},
          matchesByKey,
          matchesBySubstance,
          matchesByTopic
        })

        if (data.passB?.model && data.passB?.runDate) {
          const flagsFile = data.passB.flagsFile ?? 'pass_b_flags.json'
          fetch(dataUrl(`text/openstax/${flagsFile}`))
            .then(async (flagsRes) => {
              if (!flagsRes.ok) return
              const payload = (await flagsRes.json()) as { flags?: ReviewFlag[] }
              if (Array.isArray(payload.flags) && payload.flags.length > 0) {
                useFlagRegistry.getState().importMachineFlags(payload.flags)
              }
            })
            .catch(() => {
              // Optional machine-discrepancy sidecar
            })
        }

        // Register topic -> section links into shared TopicRegistry so TopicSearch can open OpenStax reader panels
        const topicRegistry = useTopicRegistry.getState()
        topicRegistry.unregisterSourcesForExtension('openstax')
        const tocById = new Map(flattenTocSections(get().toc).map(s => [s.id, s]))
        const topicSources: TopicTaggedSource[] = []
        for (const [topicId, matches] of Object.entries(matchesByTopic)) {
          for (const match of matches.slice(0, 3)) {
            const tocSec = tocById.get(match.sectionId)
            const label = tocSec
              ? (tocSec.kind === 'preface' ? tocSec.title : `OpenStax §${tocSec.number} ${tocSec.title}`)
              : `OpenStax (${match.sectionId})`
            topicSources.push({
              id: `openstax:${topicId}:${match.sectionId}`,
              title: label,
              topics: [topicId],
              open: { panel: 'openstax', ref: refForMention(match.sectionId, match.bestMention) },
              authors: 'OpenStax Anatomy and Physiology 2e',
              kind: 'textbook_section',
              license: data.licence,
              ownerExtensionId: 'openstax'
            })
          }
        }
        if (topicSources.length > 0) {
          topicRegistry.registerSources(topicSources, 'openstax')
        }
      })
      .catch((err) => {
        const message = err instanceof Error ? err.message : 'Failed to load OpenStax link index'
        set({ linksStatus: 'error', linksError: message })
      })
      .finally(() => {
        linksInFlight = null
      })

    return linksInFlight
  },

  loadIndex: async () => {
    if (get().indexStatus === 'ready') return
    if (indexInFlight) return indexInFlight

    set({ indexStatus: 'loading', indexError: null })
    indexInFlight = fetch(dataUrl('text/openstax/index.json'))
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = (await res.json()) as OpenStaxIndexFile
        const terms = data.terms ?? {}
        const normalizedIndex = buildNormalizedIndex(terms)
        set({
          indexStatus: 'ready',
          indexError: null,
          indexTerms: terms,
          normalizedIndex
        })
      })
      .catch((err) => {
        const message = err instanceof Error ? err.message : 'Failed to load OpenStax index'
        set({ indexStatus: 'error', indexError: message })
      })
      .finally(() => {
        indexInFlight = null
      })

    return indexInFlight
  },

  loadSection: async (sectionId) => {
    const cached = get().sectionsById[sectionId]
    if (cached) return cached

    const activeFetch = sectionInFlight.get(sectionId)
    if (activeFetch) return activeFetch

    set((s) => ({
      loadingSectionIds: { ...s.loadingSectionIds, [sectionId]: true },
      sectionErrors: Object.fromEntries(Object.entries(s.sectionErrors).filter(([k]) => k !== sectionId))
    }))

    const req = fetch(dataUrl(`text/openstax/sections/${encodeURIComponent(sectionId)}.json`))
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const section = (await res.json()) as OpenStaxSection
        set((s) => ({
          sectionsById: { ...s.sectionsById, [sectionId]: section }
        }))
        return section
      })
      .catch((err) => {
        const message = err instanceof Error ? err.message : `Failed to load section ${sectionId}`
        set((s) => ({
          sectionErrors: { ...s.sectionErrors, [sectionId]: message }
        }))
        return null
      })
      .finally(() => {
        sectionInFlight.delete(sectionId)
        set((s) => {
          const nextLoading = { ...s.loadingSectionIds }
          delete nextLoading[sectionId]
          return { loadingSectionIds: nextLoading }
        })
      })

    sectionInFlight.set(sectionId, req)
    return req
  },

  openSection: async (sectionId, target) => {
    if (!get().toc && !tocInFlight) {
      void get().loadToc()
    }
    if (get().linksStatus === 'idle' && !linksInFlight) {
      void get().loadLinks()
    }

    const nonce = ++jumpCounter
    set({
      activeSectionId: sectionId,
      pendingJump: target?.anchor || target?.query
        ? { sectionId, anchor: target.anchor, query: target.query, nonce }
        : { sectionId, nonce }
    })

    return get().loadSection(sectionId)
  },

  openRef: async (rawRef) => {
    const parsed = parseOpenStaxRef(rawRef)
    if (!parsed) return null
    return get().openSection(parsed.sectionId, {
      anchor: parsed.anchor,
      query: parsed.query
    })
  },

  getSectionsForKey: (structureKey) => get().matchesByKey[structureKey] ?? [],

  getSectionsForSubstance: (substanceKey) => get().matchesBySubstance[substanceKey] ?? [],

  getSectionsForTopic: (topicId) => get().matchesByTopic[topicId] ?? [],

  clearJump: () => set({ pendingJump: null })
}))

/** Inspector predicate: visible whenever the selected entity maps to a structure key that has OpenStax matches (or links not yet loaded). */
export function hasOpenStaxContext(entityId: string | null): boolean {
  const key = getStructureKeyForEntity(entityId)
  if (!key) return false
  const state = useOpenStaxStore.getState()
  if (state.linksStatus === 'ready') {
    return Boolean(state.matchesByKey[key]?.length)
  }
  return true
}
