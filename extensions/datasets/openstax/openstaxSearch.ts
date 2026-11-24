/**
 * OpenStax extension bundle — CC-BY-NC-SA-4.0
 * Adapts openstax/osbooks-anatomy-physiology (public/data/text/openstax/).
 *
 * Pure search & index lookup helpers across TOC section titles, book index terms,
 * structure keys (`key -> sections`), substance keys (`substance -> sections`), and topic IDs (`topic -> sections`).
 */
import type {
  OpenStaxIndexEntry,
  OpenStaxIndexTargetHit,
  OpenStaxSearchResults,
  OpenStaxSectionMatch,
  OpenStaxSectionSearchHit,
  OpenStaxTermSearchHit,
  OpenStaxToc,
  OpenStaxTocSection,
  OpenStaxTocSectionEntry
} from './types'

export interface OpenStaxTocLookup {
  entries: OpenStaxTocSectionEntry[]
  byId: Record<string, OpenStaxTocSectionEntry>
}

export interface NormalizedOpenStaxIndexEntry {
  entry: OpenStaxIndexEntry
  lowerTerm: string
  lowerMeanings: string[]
}

const EMPTY_TOC: OpenStaxTocLookup = { entries: [], byId: {} }

/** Flatten TOC into ordered section entries with Unit/Chapter metadata and quick ID lookup. */
export function buildTocLookup(toc: OpenStaxToc | null): OpenStaxTocLookup {
  if (!toc) return EMPTY_TOC
  const entries: OpenStaxTocSectionEntry[] = []
  const byId: Record<string, OpenStaxTocSectionEntry> = {}

  const pushEntry = (
    section: OpenStaxTocSection,
    unitNumber?: number,
    unitTitle?: string,
    chapterNumber?: number,
    chapterTitle?: string
  ) => {
    const entry: OpenStaxTocSectionEntry = {
      section,
      unitNumber,
      unitTitle,
      chapterNumber,
      chapterTitle,
      orderIndex: entries.length
    }
    entries.push(entry)
    byId[section.id] = entry
  }

  for (const sec of toc.preface) {
    pushEntry(sec)
  }
  for (const unit of toc.units) {
    for (const ch of unit.chapters) {
      for (const sec of ch.sections) {
        pushEntry(sec, unit.number, unit.title, ch.number, ch.title)
      }
    }
  }

  return { entries, byId }
}

/** Pre-normalize `index.json` entries once after lazy fetch so keystroke search stays fast. */
export function buildNormalizedIndex(
  terms: Record<string, OpenStaxIndexEntry>
): NormalizedOpenStaxIndexEntry[] {
  const list: NormalizedOpenStaxIndexEntry[] = []
  for (const entry of Object.values(terms)) {
    if (!entry || !entry.term) continue
    list.push({
      entry,
      lowerTerm: entry.term.toLowerCase(),
      lowerMeanings: (entry.meanings ?? []).map(m => m.text.toLowerCase())
    })
  }
  list.sort((a, b) => a.lowerTerm.localeCompare(b.lowerTerm))
  return list
}

function scoreFieldMatch(candidateLower: string, queryLower: string): number {
  if (!candidateLower || !queryLower) return 0
  if (candidateLower === queryLower) return 100
  if (candidateLower.startsWith(queryLower)) return 80
  if (candidateLower.includes(` ${queryLower}`) || candidateLower.includes(`-${queryLower}`)) return 65
  if (candidateLower.includes(queryLower)) return 45
  return 0
}

function resolveOrderedSections(
  sectionIds: string[],
  tocById: Record<string, OpenStaxTocSectionEntry>
): OpenStaxTocSection[] {
  const resolved = sectionIds
    .map(id => tocById[id])
    .filter((item): item is OpenStaxTocSectionEntry => Boolean(item))
  resolved.sort((a, b) => a.orderIndex - b.orderIndex)
  return resolved.map(item => item.section)
}

function searchSectionTitles(
  tocLookup: OpenStaxTocLookup,
  queryLower: string,
  limit: number
): OpenStaxSectionSearchHit[] {
  const numberQuery = queryLower.replace(/^§+/, '').trim()
  const hits: OpenStaxSectionSearchHit[] = []

  for (const item of tocLookup.entries) {
    const titleScore = scoreFieldMatch(item.section.title.toLowerCase(), queryLower)
    const numScore = numberQuery
      ? scoreFieldMatch(item.section.number.toLowerCase(), numberQuery)
      : 0
    const chapterScore = item.chapterTitle
      ? Math.round(scoreFieldMatch(item.chapterTitle.toLowerCase(), queryLower) * 0.55)
      : 0

    const score = Math.max(titleScore, numScore, chapterScore)
    if (score <= 0) continue

    const parts = [
      typeof item.unitNumber === 'number' ? `Unit ${item.unitNumber}` : undefined,
      typeof item.chapterNumber === 'number' && item.chapterTitle
        ? `Ch. ${item.chapterNumber}: ${item.chapterTitle}`
        : undefined
    ].filter(Boolean)

    hits.push({
      section: item.section,
      breadcrumb: parts.length > 0 ? parts.join(' › ') : undefined,
      score
    })
  }

  hits.sort((a, b) => b.score - a.score || a.section.number.localeCompare(b.section.number, undefined, { numeric: true }))
  return hits.slice(0, limit)
}

function searchTerms(
  normalizedIndex: NormalizedOpenStaxIndexEntry[],
  tocById: Record<string, OpenStaxTocSectionEntry>,
  queryLower: string,
  limit: number
): OpenStaxTermSearchHit[] {
  const hits: OpenStaxTermSearchHit[] = []

  for (const item of normalizedIndex) {
    let score = scoreFieldMatch(item.lowerTerm, queryLower)
    if (score === 0 && queryLower.length >= 3) {
      if (item.lowerMeanings.some(m => m.includes(queryLower))) {
        score = 20
      }
    }
    if (score <= 0) continue

    const sections = resolveOrderedSections(item.entry.sections, tocById)
    const primaryId = sections[0]?.id ?? item.entry.sections[0]
    const preview =
      item.entry.meanings?.find(m => m.section === primaryId)?.text ??
      item.entry.meanings?.[0]?.text

    hits.push({
      entry: item.entry,
      sections,
      sectionIds: item.entry.sections,
      preview,
      score
    })
  }

  hits.sort((a, b) => (
    b.score - a.score ||
    a.entry.term.length - b.entry.term.length ||
    a.entry.term.localeCompare(b.entry.term)
  ))
  return hits.slice(0, limit)
}

function collectTargetHits(
  index: Record<string, OpenStaxSectionMatch[]>,
  kind: 'key' | 'substance' | 'topic',
  queryLower: string,
  out: OpenStaxIndexTargetHit[]
): void {
  for (const [id, matches] of Object.entries(index)) {
    if (!matches || matches.length === 0) continue
    const rawScore = scoreFieldMatch(id.toLowerCase(), queryLower)
    const spacedScore = scoreFieldMatch(id.replace(/-/g, ' ').toLowerCase(), queryLower)
    const score = Math.max(rawScore, spacedScore)
    if (score <= 0) continue
    out.push({ id, kind, matches, score })
  }
}

function searchTargetMaps(
  matchesByKey: Record<string, OpenStaxSectionMatch[]>,
  matchesBySubstance: Record<string, OpenStaxSectionMatch[]>,
  matchesByTopic: Record<string, OpenStaxSectionMatch[]>,
  queryLower: string,
  limit: number
): OpenStaxIndexTargetHit[] {
  const hits: OpenStaxIndexTargetHit[] = []
  collectTargetHits(matchesByKey, 'key', queryLower, hits)
  collectTargetHits(matchesBySubstance, 'substance', queryLower, hits)
  collectTargetHits(matchesByTopic, 'topic', queryLower, hits)

  hits.sort((a, b) => (
    b.score - a.score ||
    (b.matches[0]?.score ?? 0) - (a.matches[0]?.score ?? 0) ||
    b.matches.length - a.matches.length ||
    a.id.localeCompare(b.id)
  ))
  return hits.slice(0, limit)
}

export interface SearchOpenStaxParams {
  query: string
  tocLookup: OpenStaxTocLookup
  normalizedIndex: NormalizedOpenStaxIndexEntry[]
  matchesByKey: Record<string, OpenStaxSectionMatch[]>
  matchesBySubstance?: Record<string, OpenStaxSectionMatch[]>
  matchesByTopic: Record<string, OpenStaxSectionMatch[]>
  maxSections?: number
  maxTerms?: number
  maxTargets?: number
}

/** Search OpenStax TOC section titles, index terms, structure keys, substance keys, and topic IDs. */
export function searchOpenStaxCatalog({
  query,
  tocLookup,
  normalizedIndex,
  matchesByKey,
  matchesBySubstance = {},
  matchesByTopic,
  maxSections = 10,
  maxTerms = 18,
  maxTargets = 10
}: SearchOpenStaxParams): OpenStaxSearchResults {
  const q = query.trim().toLowerCase()
  if (!q) {
    return { sections: [], terms: [], targets: [] }
  }

  return {
    sections: searchSectionTitles(tocLookup, q, maxSections),
    terms: searchTerms(normalizedIndex, tocLookup.byId, q, maxTerms),
    targets: searchTargetMaps(matchesByKey, matchesBySubstance, matchesByTopic, q, maxTargets)
  }
}
