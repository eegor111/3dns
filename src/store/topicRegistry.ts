import { create } from 'zustand'
import type { TopicTag, TopicTaggedSource, TopicDefinition, TopicHighlightedEntity, TopicSearchResult } from '../types/topic'
import { useStore } from './useStore'

/**
 * Normalizes a topic identifier into standard canonical form: `authority:id`.
 *
 * Rules:
 *  - 'wikidata:Q808725' -> 'wikidata:Q808725'
 *  - 'Q808725' -> 'wikidata:Q808725' (Q-number inferred as Wikidata)
 *  - 'mesh:D017704' -> 'mesh:D017704'
 *  - 'D017704' -> 'mesh:D017704' (D-number inferred as MeSH)
 *  - { authority: 'wikidata', id: 'Q808725' } -> 'wikidata:Q808725'
 */
export function normalizeTopicId(raw: TopicTag | string): string {
  if (!raw) return ''
  if (typeof raw === 'object') {
    const auth = (raw.authority || 'unknown').toLowerCase().trim()
    const id = (raw.id || '').trim()
    return `${auth}:${id}`
  }

  const str = raw.trim()
  if (str.includes(':')) {
    const idx = str.indexOf(':')
    const auth = str.slice(0, idx).toLowerCase().trim()
    const id = str.slice(idx + 1).trim()
    return `${auth}:${id}`
  }

  // Infer authority from common identifier patterns
  if (/^[Qq]\d+$/.test(str)) {
    return `wikidata:${str.toUpperCase()}`
  }
  if (/^[Dd]\d+$/.test(str)) {
    return `mesh:${str.toUpperCase()}`
  }

  return str.toLowerCase()
}

/**
 * Parses a topic identifier into a structured TopicTag.
 */
export function parseTopicId(raw: TopicTag | string): TopicTag {
  if (typeof raw === 'object') {
    return {
      authority: raw.authority.toLowerCase().trim(),
      id: raw.id.trim(),
      label: raw.label
    }
  }

  const normalized = normalizeTopicId(raw)
  const idx = normalized.indexOf(':')
  if (idx !== -1) {
    return {
      authority: normalized.slice(0, idx),
      id: normalized.slice(idx + 1)
    }
  }

  return {
    authority: 'unknown',
    id: normalized
  }
}

/**
 * Compares two topic IDs or tags; returns true if they refer to the same topic.
 */
export function topicsMatch(a: TopicTag | string, b: TopicTag | string): boolean {
  const normA = normalizeTopicId(a)
  const normB = normalizeTopicId(b)
  return normA.length > 0 && normA === normB
}

/**
 * Extracts all normalized topic IDs from a source or metadata object.
 */
export function extractTopicIds(source: TopicTaggedSource | Record<string, unknown>): string[] {
  const set = new Set<string>()

  // 1. Check `topics` array
  const topics = (source as TopicTaggedSource).topics
  if (Array.isArray(topics)) {
    for (const tag of topics) {
      const norm = normalizeTopicId(tag)
      if (norm) set.add(norm)
    }
  }

  // 2. Check `topicIds` dictionary
  const topicIds = (source as TopicTaggedSource).topicIds
  if (topicIds && typeof topicIds === 'object') {
    for (const [auth, id] of Object.entries(topicIds)) {
      if (id && typeof id === 'string') {
        const norm = normalizeTopicId(`${auth}:${id}`)
        if (norm) set.add(norm)
      }
    }
  }

  // 3. Check direct `wikidata` field
  const wikidata = (source as TopicTaggedSource).wikidata
  if (wikidata && typeof wikidata === 'string') {
    const norm = normalizeTopicId(wikidata)
    if (norm) set.add(norm)
  }

  return Array.from(set)
}

/**
 * Determines whether two sources share at least one topic ID.
 */
export function sourcesShareTopic(
  sourceA: TopicTaggedSource | Record<string, unknown>,
  sourceB: TopicTaggedSource | Record<string, unknown>
): boolean {
  const setA = new Set(extractTopicIds(sourceA))
  if (setA.size === 0) return false
  const idsB = extractTopicIds(sourceB)
  return idsB.some(id => setA.has(id))
}

/**
 * Returns all shared topic IDs between two sources.
 */
export function getSharedTopicIds(
  sourceA: TopicTaggedSource | Record<string, unknown>,
  sourceB: TopicTaggedSource | Record<string, unknown>
): string[] {
  const setA = new Set(extractTopicIds(sourceA))
  if (setA.size === 0) return []
  return extractTopicIds(sourceB).filter(id => setA.has(id))
}

// ---------------------------------------------------------------------------
// Shared Topic Registry Store (Blackboard Pattern)
// ---------------------------------------------------------------------------

interface TopicState {
  sources: Record<string, TopicTaggedSource>
  topicToSourceIds: Record<string, string[]>
  topics: Record<string, TopicDefinition>
  topicToEntities: Record<string, TopicHighlightedEntity[]>
  activeSearch: TopicSearchResult | null

  registerSource: (source: TopicTaggedSource, ownerExtensionId?: string) => void
  registerSources: (sources: TopicTaggedSource[], ownerExtensionId?: string) => void
  registerTopic: (topic: TopicDefinition, ownerExtensionId?: string) => void
  registerEntityAssociations: (
    topic: TopicTag | string,
    entities: TopicHighlightedEntity[],
    ownerExtensionId?: string
  ) => void
  /** Many topics in one state update (use for bulk loads; one-by-one calls copy the table each time) */
  registerEntityAssociationsBatch: (
    groups: { topic: TopicTag | string; entities: TopicHighlightedEntity[] }[],
    ownerExtensionId?: string
  ) => void
  unregisterSource: (sourceId: string) => void
  unregisterSourcesForExtension: (ownerExtensionId: string) => void
  searchTopics: (query: string) => TopicSearchResult[]
  setActiveSearch: (search: TopicSearchResult | null) => void
  clearActiveSearch: () => void
  getHighlightReasonForEntity: (
    entityId: string
  ) => (TopicHighlightedEntity & { topicLabel: string; topicId: string }) | undefined
  clearRegistry: () => void
}

export const useTopicRegistry = create<TopicState>((set, get) => ({
  sources: {},
  topicToSourceIds: {},
  topics: {},
  topicToEntities: {},
  activeSearch: null,

  registerSource: (source, ownerExtensionId) => {
    if (!source || !source.id) return
    const id = source.id
    const fullSource: TopicTaggedSource = {
      ...source,
      ownerExtensionId: ownerExtensionId ?? source.ownerExtensionId
    }

    const topicIds = extractTopicIds(fullSource)
    const { sources, topicToSourceIds } = get()

    const nextSources = { ...sources, [id]: fullSource }
    const nextTopicMap = { ...topicToSourceIds }

    for (const t of topicIds) {
      const existing = nextTopicMap[t] ? [...nextTopicMap[t]] : []
      if (!existing.includes(id)) {
        existing.push(id)
        nextTopicMap[t] = existing
      }
    }

    set({ sources: nextSources, topicToSourceIds: nextTopicMap })
  },

  registerSources: (sourcesList, ownerExtensionId) => {
    if (!sourcesList || sourcesList.length === 0) return
    const { sources, topicToSourceIds } = get()
    const nextSources = { ...sources }
    const nextTopicMap = { ...topicToSourceIds }

    for (const source of sourcesList) {
      if (!source || !source.id) continue
      const id = source.id
      const fullSource: TopicTaggedSource = {
        ...source,
        ownerExtensionId: ownerExtensionId ?? source.ownerExtensionId
      }
      nextSources[id] = fullSource
      const topicIds = extractTopicIds(fullSource)
      for (const t of topicIds) {
        const existing = nextTopicMap[t] ? [...nextTopicMap[t]] : []
        if (!existing.includes(id)) {
          existing.push(id)
          nextTopicMap[t] = existing
        }
      }
    }

    set({ sources: nextSources, topicToSourceIds: nextTopicMap })
  },

  registerTopic: (topic, ownerExtensionId) => {
    if (!topic || !topic.id) return
    const norm = normalizeTopicId(topic.id)
    const { topics } = get()
    set({
      topics: {
        ...topics,
        [norm]: {
          ...topic,
          id: norm,
          ownerExtensionId: ownerExtensionId ?? topic.ownerExtensionId
        }
      }
    })
  },

  registerEntityAssociations: (topic, entities, ownerExtensionId) => {
    get().registerEntityAssociationsBatch([{ topic, entities }], ownerExtensionId)
  },

  registerEntityAssociationsBatch: (groups, ownerExtensionId) => {
    const { topicToEntities, sources } = get()
    const next = { ...topicToEntities }
    let changed = false

    for (const { topic, entities } of groups) {
      if (!topic || !entities || entities.length === 0) continue
      const norm = normalizeTopicId(topic)
      const existing = next[norm] ? [...next[norm]] : []

      for (const ent of entities) {
        const sourceTitles =
          ent.sourceTitles && ent.sourceTitles.length > 0
            ? ent.sourceTitles
            : (ent.sources || []).map(sId => sources[sId]?.title).filter(Boolean) as string[]

        const fullEnt: TopicHighlightedEntity = {
          ...ent,
          ownerExtensionId: ownerExtensionId ?? ent.ownerExtensionId,
          sourceTitles
        }
        const existingIdx = existing.findIndex(e => e.entityId === fullEnt.entityId)
        if (existingIdx !== -1) {
          existing[existingIdx] = fullEnt
        } else {
          existing.push(fullEnt)
        }
      }
      next[norm] = existing
      changed = true
    }

    if (changed) set({ topicToEntities: next })
  },

  unregisterSource: (sourceId) => {
    const { sources, topicToSourceIds } = get()
    if (!sources[sourceId]) return
    const nextSources = { ...sources }
    delete nextSources[sourceId]

    const nextTopicMap: Record<string, string[]> = {}
    for (const [topic, ids] of Object.entries(topicToSourceIds)) {
      const filtered = ids.filter(id => id !== sourceId)
      if (filtered.length > 0) {
        nextTopicMap[topic] = filtered
      }
    }

    set({ sources: nextSources, topicToSourceIds: nextTopicMap })
  },

  unregisterSourcesForExtension: (ownerExtensionId) => {
    const { sources, topicToSourceIds, topics, topicToEntities, activeSearch } = get()
    const nextSources = { ...sources }
    const removedIds = new Set<string>()

    for (const [id, src] of Object.entries(sources)) {
      if (src.ownerExtensionId === ownerExtensionId) {
        delete nextSources[id]
        removedIds.add(id)
      }
    }

    const nextTopics = { ...topics }
    for (const [id, top] of Object.entries(topics)) {
      if (top.ownerExtensionId === ownerExtensionId) {
        delete nextTopics[id]
      }
    }

    const nextEntities: Record<string, TopicHighlightedEntity[]> = {}
    for (const [top, ents] of Object.entries(topicToEntities)) {
      const filtered = ents.filter(e => e.ownerExtensionId !== ownerExtensionId)
      if (filtered.length > 0) {
        nextEntities[top] = filtered
      }
    }

    const nextTopicMap: Record<string, string[]> = {}
    for (const [topic, ids] of Object.entries(topicToSourceIds)) {
      const filtered = ids.filter(id => !removedIds.has(id))
      if (filtered.length > 0) {
        nextTopicMap[topic] = filtered
      }
    }

    let nextActiveSearch = activeSearch
    if (activeSearch) {
      const activeNorm = normalizeTopicId(activeSearch.topic.id)
      if (!nextTopics[activeNorm] && (nextTopicMap[activeNorm] || []).length === 0) {
        nextActiveSearch = null
        useStore.getState().setMarkedEntityIds([])
      }
    }

    set({
      sources: nextSources,
      topicToSourceIds: nextTopicMap,
      topics: nextTopics,
      topicToEntities: nextEntities,
      activeSearch: nextActiveSearch
    })
  },

  searchTopics: (query: string) => {
    const q = query.trim().toLowerCase()
    if (!q) return []

    const { sources, topicToSourceIds, topics, topicToEntities } = get()
    const allTopicKeys = new Set<string>()

    Object.keys(topics).forEach(k => allTopicKeys.add(k))
    Object.keys(topicToSourceIds).forEach(k => allTopicKeys.add(k))
    Object.keys(topicToEntities).forEach(k => allTopicKeys.add(k))

    const scoredMatches: { topicKey: string; score: number }[] = []

    for (const key of allTopicKeys) {
      const topicDef = topics[key]
      const label = topicDef?.label?.toLowerCase() || ''
      const aliases = topicDef?.aliases?.map(a => a.toLowerCase()) || []
      const desc = topicDef?.description?.toLowerCase() || ''
      const lowerKey = key.toLowerCase()

      let score = 0

      if (lowerKey === q || lowerKey.endsWith(`:${q}`) || label === q) {
        score = 100
      } else if (label.startsWith(q) || aliases.some(a => a === q)) {
        score = 85
      } else if (aliases.some(a => a.startsWith(q))) {
        score = 80
      } else if (label.includes(q) || aliases.some(a => a.includes(q))) {
        score = 65
      } else if (lowerKey.includes(q)) {
        score = 50
      } else if (desc.includes(q)) {
        score = 40
      } else {
        const sourceIds = topicToSourceIds[key] || []
        const hasMatchingSource = sourceIds.some(sId => {
          const s = sources[sId]
          return s && (s.title.toLowerCase().includes(q) || s.excerpt?.toLowerCase().includes(q))
        })
        if (hasMatchingSource) {
          score = 35
        } else {
          const entities = topicToEntities[key] || []
          const hasMatchingEntity = entities.some(e => {
            return (
              e.entityId.toLowerCase().includes(q) ||
              e.entityName?.toLowerCase().includes(q) ||
              e.why.toLowerCase().includes(q)
            )
          })
          if (hasMatchingEntity) {
            score = 30
          }
        }
      }

      if (score > 0) {
        scoredMatches.push({ topicKey: key, score })
      }
    }

    scoredMatches.sort((a, b) => b.score - a.score)

    return scoredMatches.map(({ topicKey }) => {
      const topicDef = topics[topicKey]
      const parsed = parseTopicId(topicKey)
      const sourceIds = topicToSourceIds[topicKey] || []
      const topicSources = sourceIds.map(id => sources[id]).filter(Boolean)
      const rawEntities = topicToEntities[topicKey] || []

      const highlightedEntities = rawEntities.map(entity => {
        if (!entity.sourceTitles || entity.sourceTitles.length === 0) {
          const titles = (entity.sources || [])
            .map(sId => sources[sId]?.title)
            .filter(Boolean) as string[]
          return { ...entity, sourceTitles: titles }
        }
        return entity
      })

      return {
        topic: {
          authority: parsed.authority,
          id: parsed.id,
          label: topicDef?.label || parsed.id
        },
        query,
        sources: topicSources,
        highlightedEntities
      }
    })
  },

  setActiveSearch: (result) => {
    set({ activeSearch: result })
    if (result && result.highlightedEntities.length > 0) {
      const ids = result.highlightedEntities.map(e => e.entityId)
      useStore.getState().setMarkedEntityIds(ids)
    } else {
      useStore.getState().setMarkedEntityIds([])
    }
  },

  clearActiveSearch: () => {
    get().setActiveSearch(null)
  },

  getHighlightReasonForEntity: (entityId: string) => {
    const { activeSearch } = get()
    if (!activeSearch) return undefined
    const match = activeSearch.highlightedEntities.find(
      e => e.entityId === entityId || e.entityId.toLowerCase() === entityId.toLowerCase()
    )
    if (!match) return undefined
    return {
      ...match,
      topicLabel: activeSearch.topic.label || activeSearch.topic.id,
      topicId: activeSearch.topic.id
    }
  },

  clearRegistry: () => {
    useStore.getState().setMarkedEntityIds([])
    set({
      sources: {},
      topicToSourceIds: {},
      topics: {},
      topicToEntities: {},
      activeSearch: null
    })
  }
}))

/**
 * Get all sources registered for a given topic ID.
 */
export function getSourcesForTopic(topic: TopicTag | string): TopicTaggedSource[] {
  const norm = normalizeTopicId(topic)
  if (!norm) return []
  const { sources, topicToSourceIds } = useTopicRegistry.getState()
  const ids = topicToSourceIds[norm] ?? []
  return ids.map(id => sources[id]).filter(Boolean)
}

/**
 * Find all registered sources related to a given source by sharing at least one topic.
 */
export function findRelatedSources(source: TopicTaggedSource | Record<string, unknown>): TopicTaggedSource[] {
  const topicIds = extractTopicIds(source)
  if (topicIds.length === 0) return []
  const { sources, topicToSourceIds } = useTopicRegistry.getState()
  const matchedSourceIds = new Set<string>()
  const selfId = (source as TopicTaggedSource).id

  for (const t of topicIds) {
    const ids = topicToSourceIds[t] ?? []
    for (const id of ids) {
      if (id !== selfId) {
        matchedSourceIds.add(id)
      }
    }
  }

  return Array.from(matchedSourceIds).map(id => sources[id]).filter(Boolean)
}

/**
 * Get all registered topic sources.
 */
export function getAllTopicSources(): TopicTaggedSource[] {
  return Object.values(useTopicRegistry.getState().sources)
}

/**
 * React hook to retrieve all sources tagged with a given topic ID.
 */
export function useSourcesForTopic(topic: TopicTag | string): TopicTaggedSource[] {
  const norm = normalizeTopicId(topic)
  return useTopicRegistry(state => {
    if (!norm) return []
    const ids = state.topicToSourceIds[norm] ?? []
    return ids.map(id => state.sources[id]).filter(Boolean)
  })
}
