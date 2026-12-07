import type { ExtensionSearchResult } from '@core/types'
import { formatFipatLabel, getTa2Roots, getTnaRoots, useFipatStore } from './fipatStore'
import type { Ta2Node, TnaNode } from './types'

interface IndexedFipatEntry {
  key: string
  en: string
  la: string
  lowerEn: string
  lowerLa: string
  lowerKey: string
  lowerSynonyms: string[]
}

let cachedRevision = -1
let cachedEntries: IndexedFipatEntry[] = []

function getFipatSearchIndex(): IndexedFipatEntry[] {
  const rev = useFipatStore.getState().revision
  if (rev === cachedRevision && cachedEntries.length > 0) return cachedEntries

  const byKey = new Map<string, IndexedFipatEntry>()

  const addNode = (node: TnaNode | Ta2Node) => {
    if (!node.key || byKey.has(node.key)) return
    const en = formatFipatLabel(node.en || node.la || node.key)
    const la = node.la || ''
    const syns = [...(node.synonyms?.en ?? []), ...(node.synonyms?.la ?? [])]
      .filter(Boolean)
      .map(s => s.toLowerCase())

    byKey.set(node.key, {
      key: node.key,
      en,
      la,
      lowerEn: en.toLowerCase(),
      lowerLa: la.toLowerCase(),
      lowerKey: node.key.toLowerCase(),
      lowerSynonyms: syns
    })
  }

  const walkTna = (nodes: TnaNode[]) => {
    for (const n of nodes) {
      addNode(n)
      if (n.children) walkTna(n.children)
    }
  }

  const walkTa2 = (nodes: Ta2Node[]) => {
    for (const n of nodes) {
      addNode(n)
      if (n.children) walkTa2(n.children)
    }
  }

  // TNA first so neuroanatomy canonical keys win when both trees exist
  walkTna(getTnaRoots())
  walkTa2(getTa2Roots())

  cachedEntries = Array.from(byKey.values())
  cachedRevision = rev
  return cachedEntries
}

function scoreField(text: string, q: string, tokens: string[]): number {
  if (!text) return 0
  if (text === q) return 100
  if (text.startsWith(q)) return 85
  if (text.includes(` ${q}`) || text.includes(`-${q}`)) return 70
  if (text.includes(q)) return 55
  if (tokens.length > 1 && tokens.every(t => text.includes(t))) return 45
  return 0
}

export function searchFipat(query: string, limit: number): ExtensionSearchResult[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const tokens = q.split(/\s+/).filter(Boolean)

  const hits: ExtensionSearchResult[] = []
  for (const entry of getFipatSearchIndex()) {
    let score = scoreField(entry.lowerEn, q, tokens)

    if (score < 100 && entry.lowerKey === q) {
      score = 100
    } else if (score < 85 && entry.lowerKey.startsWith(q)) {
      score = Math.max(score, 80)
    }

    if (score < 95 && entry.lowerLa) {
      const laScore = scoreField(entry.lowerLa, q, tokens)
      if (laScore > 0) score = Math.max(score, Math.min(laScore, 92))
    }

    if (score < 85 && entry.lowerSynonyms.length > 0) {
      for (const syn of entry.lowerSynonyms) {
        const synScore = scoreField(syn, q, tokens)
        if (synScore > 0) {
          score = Math.max(score, Math.min(synScore, 82))
          if (score >= 82) break
        }
      }
    }

    if (score === 0) continue

    hits.push({
      id: entry.key,
      label: entry.en,
      subtitle: entry.la ? `${entry.la} · ${entry.key}` : entry.key,
      key: entry.key,
      score
    })
  }

  hits.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label))
  return hits.slice(0, limit)
}
