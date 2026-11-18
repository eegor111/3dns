import { create } from 'zustand'
import type { ExtensionTreeItem } from '../../types/engine'

/**
 * ENIGMA extension bundle (bundles/enigma/). Data: public/data/enigma/, built by
 * bundles/enigma/scripts/build.py from the ENIGMA Toolbox normative connectome.
 *
 * One source only: connection strengths between 82 brain regions, and which meshes show
 * each region (through structure keys). Loaded on first use, not at boot.
 */

export interface EnigmaNode {
  id: string
  label: string
  enigma_id: string
  type: 'cortical' | 'subcortical'
  hemisphere: 'left' | 'right' | 'midline'
  /** First mesh of the region (single-entity hover) */
  mesh_id: string | null
  /** Every mesh that shows the region */
  entity_ids: string[]
  /** Structure keys the region was mapped to (bundles/enigma/inputs/regions.json) */
  structures: string[]
  /** How well the meshes cover the region */
  match: 'exact' | 'approximate' | 'broader' | 'none'
  center: [number, number, number]
  radius: number
}

export interface EnigmaEdge {
  id: string
  source: string
  target: string
  structural_weight: number
  functional_weight: number
}

interface EnigmaState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  nodes: EnigmaNode[]
  edges: EnigmaEdge[]
  /** Percentile cutoff of the loaded graph (the "optimal" version) */
  percentile: number | null
  load: () => Promise<void>
}

const dataUrl = (path: string) => `${import.meta.env.BASE_URL}data/enigma/${path}`

export const useEnigmaStore = create<EnigmaState>((set, get) => ({
  status: 'idle',
  nodes: [],
  edges: [],
  percentile: null,
  load: async () => {
    if (get().status !== 'idle') return
    set({ status: 'loading' })
    try {
      const manifest = await fetch(dataUrl('manifest.json')).then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      const graph = await fetch(dataUrl(manifest.default_file ?? 'graph.json')).then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      set({
        status: 'ready',
        nodes: graph.nodes ?? [],
        edges: graph.edges ?? [],
        percentile: graph.metadata?.percentile ?? null
      })
    } catch (e) {
      console.warn('ENIGMA data failed to load:', e)
      set({ status: 'error' })
    }
  }
}))

/** The region whose meshes include this entity, if any */
export function findEnigmaNode(nodes: EnigmaNode[], entityId: string | null): EnigmaNode | undefined {
  if (!entityId) return undefined
  return nodes.find(n => n.id === entityId || n.entity_ids.includes(entityId))
}

/** Connected regions, strongest first */
export function enigmaPartners(node: EnigmaNode, nodes: EnigmaNode[], edges: EnigmaEdge[]) {
  const byId = new Map(nodes.map(n => [n.id, n]))
  const partners: { partner: EnigmaNode; weight: number }[] = []
  for (const e of edges) {
    const otherId = e.source === node.id ? e.target : e.target === node.id ? e.source : null
    const partner = otherId ? byId.get(otherId) : undefined
    if (partner) partners.push({ partner, weight: e.structural_weight })
  }
  return partners.sort((a, b) => b.weight - a.weight)
}

/** Readable region name with its side: "Precentral gyrus (left)" */
export function enigmaRegionLabel(n: EnigmaNode): string {
  const side = n.hemisphere === 'left' || n.hemisphere === 'right' ? ` (${n.hemisphere})` : ''
  return n.label.replace(/\.[lr]$/, '') + side
}

/**
 * Explorer browse view. ENIGMA has no tree of its own; its regions only carry two fields of their
 * own, cortex vs deep (subcortical), and side. So: those two groups, each listed alphabetically.
 */
export async function loadEnigmaTree(): Promise<ExtensionTreeItem[]> {
  await useEnigmaStore.getState().load()
  const { nodes } = useEnigmaStore.getState()
  const group = (type: EnigmaNode['type'], label: string): ExtensionTreeItem => {
    const members = nodes.filter(n => n.type === type)
      .map(n => ({ n, label: enigmaRegionLabel(n) }))
      .sort((a, b) => a.label.localeCompare(b.label))
    return {
      id: `enigma:${type}`,
      label: `${label} (${members.length})`,
      children: members.map(({ n, label }) => ({
        id: `enigma:${n.id}`,
        label: n.entity_ids.length ? label : `${label} · not in the 3D model`,
        entityIds: n.entity_ids
      }))
    }
  }
  return [group('cortical', 'Cortex'), group('subcortical', 'Deep (subcortical) regions')]
}
