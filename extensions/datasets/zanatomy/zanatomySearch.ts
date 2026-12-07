import type { ExtensionSearchResult } from '@core/types'
import { zanatomyGroups, type ZAnatomyNode } from './zanatomyData'

interface IndexedZAnatomyEntry {
  id: string
  name: string
  lowerName: string
  key?: string
  parentName?: string
}

let cachedIndex: IndexedZAnatomyEntry[] | null = null

function getIndex(): IndexedZAnatomyEntry[] {
  if (cachedIndex) return cachedIndex
  const entries: IndexedZAnatomyEntry[] = []

  const walk = (node: ZAnatomyNode, parentName?: string) => {
    const name = typeof node.name === 'string' ? node.name.trim() : ''
    if (name) {
      const structKey = typeof node.structure === 'string' && node.structure ? node.structure : undefined
      const sideSuffix = node.side === 'left' ? '.l' : node.side === 'right' ? '.r' : ''
      entries.push({
        id: node.id,
        name,
        lowerName: name.toLowerCase(),
        key: structKey ? `${structKey}${sideSuffix}` : undefined,
        parentName
      })
    }
    if (node.children) {
      for (const child of node.children) {
        walk(child, name || parentName)
      }
    }
  }

  for (const group of zanatomyGroups) {
    walk(group)
  }

  cachedIndex = entries
  return entries
}

function scoreText(text: string, q: string, tokens: string[]): number {
  if (text === q) return 100
  if (text.startsWith(q)) return 85
  if (text.includes(` ${q}`) || text.includes(`-${q}`)) return 70
  if (text.includes(q)) return 55
  if (tokens.length > 1 && tokens.every(t => text.includes(t))) return 45
  return 0
}

export function searchZAnatomy(query: string, limit: number): ExtensionSearchResult[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const tokens = q.split(/\s+/).filter(Boolean)

  const hits: ExtensionSearchResult[] = []
  for (const entry of getIndex()) {
    const score = scoreText(entry.lowerName, q, tokens)
    if (score === 0) continue
    hits.push({
      id: entry.id,
      label: entry.name,
      subtitle: entry.parentName,
      key: entry.key,
      entityIds: [entry.id],
      score
    })
  }

  hits.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label))
  return hits.slice(0, limit)
}
