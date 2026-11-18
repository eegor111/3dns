import { create } from 'zustand'
import type { ExtensionTreeItem } from '../../types/engine'
import { hierarchyData } from '../../store/entityRegistry'
import { findNodeAndPath } from '../../utils/treeUtils'

/**
 * Yeo extension bundle (bundles/yeo/). Data: public/data/yeo/networks.json, built by
 * bundles/yeo/scripts/build.py: the Yeo 2011 seven networks per Desikan-Killiany cortical region.
 */

export interface YeoRegion {
  region: string
  /** Readable Desikan-Killiany region name, e.g. "Precuneus cortex" */
  label: string
  side: 'left' | 'right'
  /** Network code with the largest share (Vis, SomMot, DorsAttn, SalVentAttn, Limbic, Cont, Default) */
  network: string | null
  /** Share of the region's surface in each network, largest first */
  shares: Record<string, number>
  structures: string[]
  names: string[]
  /** Meshes that show the region (resolved at build time) */
  entity_ids: string[]
  match: 'exact' | 'approximate' | 'broader' | 'none'
}

export interface YeoNetwork {
  id: string
  name: string
  /** Region ids (e.g. L_precuneus) whose largest share is this network */
  regions: string[]
}

interface YeoState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  networks: YeoNetwork[]
  regions: Record<string, YeoRegion>
  load: () => Promise<void>
}

const dataUrl = (path: string) => `${import.meta.env.BASE_URL}data/yeo/${path}`

export const useYeoStore = create<YeoState>((set, get) => ({
  status: 'idle',
  networks: [],
  regions: {},
  load: async () => {
    if (get().status !== 'idle') return
    set({ status: 'loading' })
    try {
      const data = await fetch(dataUrl('networks.json')).then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      set({ status: 'ready', networks: data.networks ?? [], regions: data.regions ?? {} })
    } catch (e) {
      console.warn('Yeo network data failed to load:', e)
      set({ status: 'error' })
    }
  }
}))

/** Regions (ids) shown by the selected entity: one of its meshes, or the same structure key on the same side. */
export function regionsForEntity(regions: Record<string, YeoRegion>, entityId: string | null): string[] {
  if (!entityId) return []
  const node = findNodeAndPath(hierarchyData, entityId)?.node
  const key = node?.structure as string | undefined
  const side = node?.side as 'left' | 'right' | undefined
  return Object.entries(regions)
    .filter(([, r]) => r.entity_ids.includes(entityId) || (key && r.structures.includes(key) && (!side || r.side === side)))
    .map(([id]) => id)
}

/** Meshes that show a region */
export function regionEntityIds(r: YeoRegion): string[] {
  return r.entity_ids
}

/** Explorer browse view: the source's own organisation, 7 networks → the regions mostly in each. */
export async function loadYeoTree(): Promise<ExtensionTreeItem[]> {
  await useYeoStore.getState().load()
  const { networks, regions } = useYeoStore.getState()
  return networks.map(n => ({
    id: `yeo:${n.id}`,
    label: `${n.name} (${n.regions.length})`,
    children: n.regions.map(id => {
      const r = regions[id]
      const share = Math.round((r.shares[n.id] ?? 0) * 100)
      return {
        id: `yeo:${id}`,
        label: `${r.label} (${r.side}) · ${share}%${r.entity_ids.length ? '' : ' · not in the 3D model'}`,
        entityIds: r.entity_ids
      }
    })
  }))
}
