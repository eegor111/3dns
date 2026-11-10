/**
 * Core type definitions for peer-reviewed textbook sources,
 * linked anatomical structures, reflex arcs, and machine cross-check comparisons.
 */

export interface MachineCrossCheck {
  modelA?: string
  modelB?: string
  status: 'agreed' | 'disagreement' | 'flagged'
  flag?: string
  detail?: string
  notes?: string
}

export interface TextbookStructureMention {
  entityId: string
  entityName: string
  canonicalKey?: string
  term: string
  role?: string
  relevance: 'primary' | 'secondary'
  sourceLink: string
  crossCheck: MachineCrossCheck
}

export interface TextbookPassage {
  id: string
  sectionIndex: number
  heading: string
  text: string
  fragment?: string
  source: {
    section: string
    anchor: string
    url: string
  }
  structuresMentioned: TextbookStructureMention[]
  topics?: string[]
  crossCheck: MachineCrossCheck
}

export interface TextbookReflexArc {
  id: string
  name: string
  stimulus: string
  sensors: string[]
  afferent: string[]
  integrator: string[]
  efferent: string[]
  effectors: string[]
  response: string
  outcome: string
  source: string
}

export interface TextbookBundle {
  id: string
  title: string
  chapter: number
  chapterTitle: string
  section: string
  sectionTitle: string
  authors: string
  publisher: string
  year: number
  license: string
  licenseUrl: string
  sourceUrl: string
  topics: string[]
  topicIds: {
    wikidata?: string
    mesh?: string
  }
  extraction: {
    method: string
    models: string[]
    timestamp: string
    totalPassages: number
    totalReflexArcs: number
    agreedCount: number
    flaggedCount: number
  }
  passages: TextbookPassage[]
  reflexArcs: TextbookReflexArc[]
}

export interface BookSection {
  number: string
  title: string
  slug: string
  summary: string
  isLinked?: boolean
}

export interface BookChapter {
  number: number
  title: string
  summary: string
  sections: BookSection[]
}

export interface BookUnit {
  number: number
  title: string
  chapters: BookChapter[]
}

export interface WholeBook {
  id: string
  title: string
  edition: string
  authors: string
  publisher: string
  year: number
  license: string
  licenseUrl: string
  sourceUrl: string
  topics: string[]
  stats: {
    totalUnits: number
    totalChapters: number
    totalSections: number
    linkedSectionsCount: number
  }
  units: BookUnit[]
  linkedSections: Record<string, TextbookBundle>
}
