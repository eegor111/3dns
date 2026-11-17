/**
 * Topic identifier (e.g. Wikidata QID, MeSH Descriptor).
 *
 * Core remains domain-blind: it never keeps a hardcoded topic list,
 * contains no biological taxonomy, and only compares and indexes topic IDs.
 */

export interface TopicTag {
  authority: 'wikidata' | 'mesh' | string
  id: string
  label?: string
}

/**
 * Standard interface for any source or document carrying topic IDs.
 */
export interface TopicTaggedSource {
  id: string
  title: string
  topics?: (TopicTag | string)[]
  topicIds?: {
    wikidata?: string
    mesh?: string
    [authority: string]: string | undefined
  }
  wikidata?: string
  url?: string
  /** Optional internal panel target opened in-app when activating this source */
  open?: { panel: string; ref: string }
  authors?: string
  year?: number
  kind?: string
  license?: string
  excerpt?: string
  ownerExtensionId?: string
}

/**
 * Metadata definition of a registered topic.
 */
export interface TopicDefinition {
  id: string // canonical, e.g. "wikidata:Q808725"
  label: string
  aliases?: string[]
  description?: string
  topicIds?: {
    wikidata?: string
    mesh?: string
    [authority: string]: string | undefined
  }
  ownerExtensionId?: string
}

/**
 * A biological structure or entity associated with a topic,
 * including the explanation of why it is highlighted and the sources supporting that link.
 */
export interface TopicHighlightedEntity {
  entityId: string
  entityName?: string
  role?: string
  why: string
  sources?: string[] // source IDs
  sourceTitles?: string[]
  bounds?: { center: [number, number, number]; radius?: number }
  ownerExtensionId?: string
}

/**
 * The consolidated result of a topic search.
 */
export interface TopicSearchResult {
  topic: TopicTag
  query: string
  sources: TopicTaggedSource[]
  highlightedEntities: TopicHighlightedEntity[]
}
