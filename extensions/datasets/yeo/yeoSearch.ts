import type { ExtensionSearchResult } from '@core/types'
import { regionEntityIds, useYeoStore } from './yeoStore'

const NETWORK_ALIASES: Record<string, string[]> = {
  Default: ['default mode network', 'dmn'],
  Cont: ['frontoparietal', 'executive control', 'central executive'],
  SalVentAttn: ['salience', 'ventral attention'],
  DorsAttn: ['dorsal attention'],
  SomMot: ['somatomotor', 'sensorimotor'],
  Vis: ['visual network'],
  Limbic: ['limbic network']
}

function scoreField(text: string, q: string, tokens: string[]): number {
  if (!text) return 0
  if (text === q) return 100
  if (text.startsWith(q)) return 88
  if (text.includes(` ${q}`) || text.includes(`-${q}`)) return 72
  if (text.includes(q)) return 58
  if (tokens.length > 1 && tokens.every(t => text.includes(t))) return 48
  return 0
}

export function searchYeo(query: string, limit: number): ExtensionSearchResult[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const tokens = q.split(/\s+/).filter(Boolean)

  const { status, networks, regions } = useYeoStore.getState()
  if (status !== 'ready') return []

  const hits: ExtensionSearchResult[] = []

  for (const net of networks) {
    const candidates = [
      net.name.toLowerCase(),
      `${net.name.toLowerCase()} network`,
      net.id.toLowerCase(),
      ...(NETWORK_ALIASES[net.id] ?? [])
    ]

    let score = 0
    for (const c of candidates) {
      const s = scoreField(c, q, tokens)
      if (s > score) score = s
    }
    if (score === 0) continue

    const meshIds = net.regions.flatMap(id => (regions[id] ? regionEntityIds(regions[id]) : []))
    hits.push({
      id: `yeo7:${net.id}`,
      label: `${net.name} network`,
      subtitle: `${net.regions.length} cortical regions`,
      key: `yeo7:${net.id}`,
      entityIds: meshIds,
      score,
      onSelect: () => {
        const store = useYeoStore.getState()
        if (store.highlightedNetworkId !== net.id) {
          store.toggleHighlightNetwork(net.id)
        }
      }
    })
  }

  hits.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label))
  return hits.slice(0, limit)
}
