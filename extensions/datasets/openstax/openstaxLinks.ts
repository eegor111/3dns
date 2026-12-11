/**
 * OpenStax extension bundle — CC-BY-NC-SA-4.0
 * Adapts openstax/osbooks-anatomy-physiology (public/data/text/openstax/).
 *
 * Shared helpers for structure-key resolution (via core entityLinks + hierarchyData),
 * links indexing, and Inspector snippet extraction.
 */
import {
  findNodeAndPath,
  getEntityAvailability,
  getEntityIdsByStructure,
  getIdsWithPrefix,
  hierarchyData,
  hoverEntity,
  resolveEntityKey,
  useStore
} from '@core/store'
import type {
  OpenStaxLinksFile,
  OpenStaxMention,
  OpenStaxSection,
  OpenStaxSectionMatch,
  OpenStaxSnippet
} from './types'

const FIPAT_KEY_RE = /^(TNA|TA2):\d+(?:\.[lr])?$/

/** Strip an optional `.l` / `.r` lateralization suffix from a canonical FIPAT key. */
function stripSideSuffix(key: string): string {
  return key.endsWith('.l') || key.endsWith('.r') ? key.slice(0, -2) : key
}

/**
 * Resolve the primary 3D/Explorer entity ID for a structure key using core's entityLinks index
 * (the exact same lookup used by bindings and contributed Explorer trees).
 */
export function resolvePrimaryEntityForKey(structureKey?: string | null): string | null {
  if (!structureKey) return null
  const ids = getEntityIdsByStructure(structureKey)
  return ids[0] ?? null
}

/**
 * Link colour for a structure key, same rule as the Wikipedia card: light red when one of its meshes
 * is drawn, dim light red when its meshes aren't loaded, accent (yellow) when it has no mesh.
 */
export function structureLinkColor(structureKey: string): string {
  const ids = getEntityIdsByStructure(structureKey)
  if (ids.length === 0) return 'var(--text-interactive)'
  const drawn = ids.some(id => {
    const a = getEntityAvailability(id)
    return a === null || a === 'drawn'
  })
  return drawn ? 'var(--text-entity-link)' : 'var(--text-entity-link-off)'
}

/** Resolve the unsided canonical structure key for a 3D entity ID, FIPAT key, or native ontology ID. */
export function getStructureKeyForEntity(
  entityId: string | null | undefined,
  matchesByKey?: Record<string, unknown>
): string | undefined {
  const key = resolveEntityKey(entityId)
  if (!key) return undefined
  if (FIPAT_KEY_RE.test(key)) {
    return stripSideSuffix(key)
  }
  const candidates = [
    ...getIdsWithPrefix(key, 'TNA', { fallbackToBase: true }),
    ...getIdsWithPrefix(key, 'TA2', { fallbackToBase: true })
  ].map(stripSideSuffix)
  if (candidates.length === 0) return undefined
  if (matchesByKey) {
    const hit = candidates.find(c => Object.prototype.hasOwnProperty.call(matchesByKey, c))
    if (hit) return hit
  }
  return candidates[0]
}

/** Hover-highlight a structure key in 3D via shared hoverEntity (or clear when null). */
export function hoverStructureByKey(structureKey: string | null): void {
  if (!structureKey) {
    hoverEntity(null)
    return
  }
  const entityId = resolvePrimaryEntityForKey(structureKey)
  if (entityId) hoverEntity(entityId)
}

/** Select and camera-frame a structure key in 3D, or select its canonical FIPAT key directly when no mesh exists. */
export function selectStructureByKey(structureKey: string): void {
  const { setSelectedNodeId, setTargetBounds } = useStore.getState()
  const entityId = resolvePrimaryEntityForKey(structureKey)
  if (!entityId) {
    if (FIPAT_KEY_RE.test(structureKey)) {
      setSelectedNodeId(structureKey)
    }
    return
  }

  const match = findNodeAndPath(hierarchyData, entityId)
  setSelectedNodeId(entityId)
  if (match?.node?.center) {
    setTargetBounds({
      center: match.node.center,
      radius: match.node.radius || 0.1
    })
  }
}

/** Group a section's mentions by exact field path, sorted ascending by start offset. */
export function buildPathMentionsMap(mentions: OpenStaxMention[]): Map<string, OpenStaxMention[]> {
  const byPath = new Map<string, OpenStaxMention[]>()
  for (const mention of mentions) {
    const path = mention.position?.path
    if (!path) continue
    let list = byPath.get(path)
    if (!list) {
      list = []
      byPath.set(path, list)
    }
    list.push(mention)
  }
  for (const list of byPath.values()) {
    list.sort((a, b) => a.position.start - b.position.start)
  }
  return byPath
}

function scoreMentionForSection(path: string): number {
  if (path === 'title') return 25
  if (path.startsWith('glossary[')) return 8
  if (path.startsWith('objectives[')) return 3
  if (path.includes('.problem[') || path.includes('.solution[')) return 0.5
  return 2
}

function preliminaryMentionRank(m: OpenStaxMention): number {
  const p = m.position.path
  if (p.startsWith('blocks[') && !p.includes('.problem[') && !p.includes('.solution[')) return 0
  if (p.startsWith('glossary[')) return 1
  if (p.startsWith('objectives[')) return 2
  if (p === 'title') return 3
  return 4
}

/** Build the `#glossary` / `#block-N` / `?q=` reader ref for a single mention in a section. */
export function refForMention(sectionId: string, mention: OpenStaxMention): string {
  const { path, blockIndex } = mention.position
  if (path.startsWith('glossary[')) return `${sectionId}#glossary`
  if (typeof blockIndex === 'number') return `${sectionId}#block-${blockIndex}`
  if (mention.surface) return `${sectionId}?q=${encodeURIComponent(mention.surface)}`
  return sectionId
}

/** Group and rank sections per mention field (`key`, `substance`, or `topic`) from links.json. */
function buildMatchesByField(
  links: OpenStaxLinksFile,
  getField: (m: OpenStaxMention) => string | undefined
): Record<string, OpenStaxSectionMatch[]> {
  const byValue = new Map<string, OpenStaxSectionMatch[]>()

  for (const [sectionId, mentions] of Object.entries(links.sections || {})) {
    const perValue = new Map<string, OpenStaxMention[]>()
    for (const mention of mentions) {
      const value = getField(mention)?.trim()
      if (!value) continue
      let list = perValue.get(value)
      if (!list) {
        list = []
        perValue.set(value, list)
      }
      list.push(mention)
    }

    for (const [value, valueMentions] of perValue.entries()) {
      let score = 0
      let best = valueMentions[0]
      let bestRank = preliminaryMentionRank(best)

      for (const m of valueMentions) {
        score += scoreMentionForSection(m.position.path)
        const rank = preliminaryMentionRank(m)
        const bestIdx = best.position.blockIndex ?? Number.MAX_SAFE_INTEGER
        const curIdx = m.position.blockIndex ?? Number.MAX_SAFE_INTEGER
        if (
          rank < bestRank ||
          (rank === bestRank && (curIdx < bestIdx || (curIdx === bestIdx && m.position.start < best.position.start)))
        ) {
          best = m
          bestRank = rank
        }
      }

      let bucket = byValue.get(value)
      if (!bucket) {
        bucket = []
        byValue.set(value, bucket)
      }
      bucket.push({
        sectionId,
        score,
        mentionCount: valueMentions.length,
        bestMention: best,
        mentions: valueMentions
      })
    }
  }

  const out: Record<string, OpenStaxSectionMatch[]> = {}
  for (const [value, matches] of byValue.entries()) {
    matches.sort((a, b) => (
      b.score - a.score ||
      b.mentionCount - a.mentionCount ||
      a.sectionId.localeCompare(b.sectionId)
    ))
    out[value] = matches
  }
  return out
}

/** Build `structureKey -> ranked OpenStaxSectionMatch[]` from links.json once at load time. */
export function buildStructureMatchesIndex(
  links: OpenStaxLinksFile
): Record<string, OpenStaxSectionMatch[]> {
  return buildMatchesByField(links, m => m.key)
}

/** Build `substanceKey -> ranked OpenStaxSectionMatch[]` from links.json once at load time. */
export function buildSubstanceMatchesIndex(
  links: OpenStaxLinksFile
): Record<string, OpenStaxSectionMatch[]> {
  return buildMatchesByField(links, m => m.substance)
}

/** Build `topicId -> ranked OpenStaxSectionMatch[]` from links.json once at load time. */
export function buildTopicMatchesIndex(
  links: OpenStaxLinksFile
): Record<string, OpenStaxSectionMatch[]> {
  return buildMatchesByField(links, m => m.topic)
}

/** Resolve a mention's JSON path (e.g. `blocks[5].rows[1][0]`) to its string in a section. */
export function readTextAtPath(section: OpenStaxSection, path: string): string | null {
  if (!path) return null
  const tokens: Array<string | number> = []
  const tokenRe = /([^.[\]]+)|\[(\d+)\]/g
  let match: RegExpExecArray | null
  while ((match = tokenRe.exec(path)) !== null) {
    if (match[1] !== undefined) tokens.push(match[1])
    else if (match[2] !== undefined) tokens.push(Number(match[2]))
  }

  let cur: unknown = section
  for (const token of tokens) {
    if (cur === null || typeof cur !== 'object') return null
    if (typeof token === 'number') {
      if (!Array.isArray(cur) || token < 0 || token >= cur.length) return null
      cur = cur[token]
    } else {
      cur = (cur as Record<string, unknown>)[token]
    }
  }
  return typeof cur === 'string' ? cur : null
}

function snippetPriority(section: OpenStaxSection, m: OpenStaxMention, text: string): number {
  const p = m.position.path
  if (p.includes('.problem[') || p.includes('.solution[')) return 5
  if (p.startsWith('objectives[')) return 4
  if (p === 'title' || (p.startsWith('glossary[') && p.endsWith('.term'))) return 6
  if (p.startsWith('glossary[')) return text.length >= 25 ? 1 : 3

  const bi = m.position.blockIndex
  const topBlock = typeof bi === 'number' ? section.blocks[bi] : undefined
  if (/^blocks\[\d+\]\.text$/.test(p) && topBlock?.type === 'paragraph') {
    return text.length >= 60 ? 0 : 2
  }
  if (p.includes('.blocks[')) return 2
  return 3
}

function trimSnippetWindow(
  fullText: string,
  start: number,
  end: number,
  maxChars = 260
): { text: string; highlightStart: number; highlightEnd: number } {
  const safeStart = Math.max(0, Math.min(start, fullText.length))
  const safeEnd = Math.max(safeStart, Math.min(end, fullText.length))

  if (fullText.length <= maxChars) {
    return { text: fullText, highlightStart: safeStart, highlightEnd: safeEnd }
  }

  let winStart = 0
  if (safeEnd > maxChars - 24) {
    winStart = Math.max(0, safeStart - 90)
    if (winStart > 0) {
      const nextSpace = fullText.indexOf(' ', winStart)
      if (nextSpace > 0 && nextSpace < safeStart) {
        winStart = nextSpace + 1
      }
    }
  }

  let winEnd = Math.min(fullText.length, Math.max(winStart + maxChars, safeEnd + 16))
  if (winEnd < fullText.length) {
    const prevSpace = fullText.lastIndexOf(' ', winEnd)
    if (prevSpace > safeEnd && prevSpace > winStart + 80) {
      winEnd = prevSpace
    }
  }

  const prefix = winStart > 0 ? '…' : ''
  const suffix = winEnd < fullText.length ? '…' : ''
  const slice = fullText.slice(winStart, winEnd).trimEnd()
  const maxHighlight = prefix.length + slice.length
  return {
    text: `${prefix}${slice}${suffix}`,
    highlightStart: Math.min(maxHighlight, prefix.length + (safeStart - winStart)),
    highlightEnd: Math.min(maxHighlight, prefix.length + (safeEnd - winStart))
  }
}

function contextLabelForPath(path: string): string | undefined {
  if (path.startsWith('glossary[')) return 'Key Terms'
  if (path.startsWith('objectives[')) return 'Learning Objectives'
  if (path.includes('.problem[') || path.includes('.solution[')) return 'Exercise'
  return undefined
}

/** Extract the clearest text snippet and reader jump ref for a structure's mentions in a loaded section. */
export function extractSnippetForSection(
  section: OpenStaxSection,
  mentions: OpenStaxMention[]
): OpenStaxSnippet | null {
  let best: { mention: OpenStaxMention; fullText: string; rank: number } | null = null

  for (const mention of mentions) {
    const fullText = readTextAtPath(section, mention.position.path)
    if (!fullText) continue
    const rank = snippetPriority(section, mention, fullText)
    if (!best) {
      best = { mention, fullText, rank }
      continue
    }
    const bestIdx = best.mention.position.blockIndex ?? Number.MAX_SAFE_INTEGER
    const curIdx = mention.position.blockIndex ?? Number.MAX_SAFE_INTEGER
    if (
      rank < best.rank ||
      (rank === best.rank && (curIdx < bestIdx || (curIdx === bestIdx && mention.position.start < best.mention.position.start)))
    ) {
      best = { mention, fullText, rank }
    }
  }

  if (!best) return null

  const { mention, fullText } = best
  const { path, start, end } = mention.position
  const trimmed = trimSnippetWindow(fullText, start, end)

  return {
    text: trimmed.text,
    highlightStart: trimmed.highlightStart,
    highlightEnd: trimmed.highlightEnd,
    ref: refForMention(section.id, mention),
    contextLabel: contextLabelForPath(path),
    mention
  }
}
