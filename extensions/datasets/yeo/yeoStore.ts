import { create } from 'zustand'
import type { EntityNode, ExtensionTreeItem } from '@core/types'
import { findNodeAndPath, getEntityIdsByStructure, hierarchyData, useEntityRegistry, useStore } from '@core/store'

/**
 * Standalone Yeo 2011 brain networks extension (bundles/yeo/).
 * Data: `public/data/yeo/networks.json`, anchored purely to canonical FIPAT keys (TNA:/TA2:).
 * Meshes are resolved dynamically at runtime through Core's structure-key index.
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
  /** Canonical FIPAT structure keys (TNA:/TA2:) */
  structures: string[]
  names: string[]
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
  /** Network currently highlighted in 3D via markedEntityIds, or null */
  highlightedNetworkId: string | null
  revision: number
  load: () => Promise<void>
  toggleHighlightNetwork: (networkId: string | null) => void
}

const FIPAT_KEY_RE = /^(TNA|TA2):\d+(?:\.[lr])?$/
const dataUrl = (path: string) => `${import.meta.env.BASE_URL}data/yeo/${path}`

export const useYeoStore = create<YeoState>((set, get) => ({
  status: 'idle',
  networks: [],
  regions: {},
  highlightedNetworkId: null,
  revision: 0,
  load: async () => {
    if (get().status !== 'idle') return
    set({ status: 'loading' })
    try {
      const data = await fetch(dataUrl('networks.json')).then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      set(s => ({
        status: 'ready',
        networks: data.networks ?? [],
        regions: data.regions ?? {},
        revision: s.revision + 1
      }))
    } catch (e) {
      console.warn('Yeo network data failed to load:', e)
      set({ status: 'error' })
    }
  },
  toggleHighlightNetwork: (networkId) => {
    const { highlightedNetworkId, networks, regions } = get()
    if (!networkId || highlightedNetworkId === networkId) {
      set({ highlightedNetworkId: null })
      useStore.getState().setMarkedEntityIds([])
      return
    }
    const net = networks.find(n => n.id === networkId)
    if (!net) return
    const meshIds = net.regions.flatMap(id => (regions[id] ? regionEntityIds(regions[id]) : []))
    set({ highlightedNetworkId: networkId })
    useStore.getState().setMarkedEntityIds(meshIds)
  }
}))

/** Collect descendant mesh IDs on `side` under a folder entity node (e.g. Insula folder -> Insula.l/.r). */
function collectMeshesOnSide(rootId: string, side: 'left' | 'right'): string[] {
  const node = findNodeAndPath(hierarchyData, rootId)?.node as EntityNode | undefined
  if (!node) return []
  const out: string[] = []
  const stack: EntityNode[] = [node]
  while (stack.length > 0) {
    const cur = stack.pop()!
    if (cur.type === 'mesh' && cur.side === side) {
      out.push(cur.id)
    }
    if (cur.children) {
      for (const child of cur.children) stack.push(child)
    }
  }
  return out
}

/** Resolve all currently registered 3D mesh IDs for a Yeo cortical region through its canonical FIPAT keys. */
export function regionEntityIds(r: YeoRegion): string[] {
  const found = new Set<string>()
  for (const key of r.structures) {
    const direct = getEntityIdsByStructure(key, r.side)
    if (direct.length > 0) {
      for (const id of direct) found.add(id)
      continue
    }
    // Fallback for unsided folder nodes carrying the canonical key (e.g. Insula)
    for (const groupId of getEntityIdsByStructure(key)) {
      for (const meshId of collectMeshesOnSide(groupId, r.side)) {
        found.add(meshId)
      }
    }
  }
  return Array.from(found).sort()
}

/** Regions (ids) matching the selected 3D entity or canonical FIPAT key on the same side. */
export function regionsForEntity(regions: Record<string, YeoRegion>, entityId: string | null): string[] {
  if (!entityId) return []
  let key: string | undefined
  let side: 'left' | 'right' | undefined
  if (FIPAT_KEY_RE.test(entityId)) {
    side = entityId.endsWith('.l') ? 'left' : entityId.endsWith('.r') ? 'right' : undefined
    key = side ? entityId.slice(0, -2) : entityId
  } else {
    const info = findNodeAndPath(hierarchyData, entityId)
    const node = info?.node
    side = node?.side as 'left' | 'right' | undefined
    key = node?.structure as string | undefined
    // If a leaf mesh has no direct key (e.g. Insula Destrieux child mesh), check its parent folder's key
    if (!key && info?.path) {
      for (let i = info.path.length - 1; i >= 1; i--) {
        const ancestorKey = info.path[i]?.structure
        if (typeof ancestorKey === 'string' && ancestorKey) {
          key = ancestorKey
          break
        }
      }
    }
  }
  if (!key) return []
  return Object.entries(regions)
    .filter(([, r]) => r.structures.includes(key!) && (!side || r.side === side))
    .map(([id]) => id)
}

let cachedYeoTreeKey = ''
let cachedYeoTreeItems: ExtensionTreeItem[] = []

/** Build the Yeo Explorer tree (7 networks -> regions), resolving 3D meshes dynamically via FIPAT keys. */
export function getYeoTreeItems(): ExtensionTreeItem[] {
  const { networks, regions, revision } = useYeoStore.getState()
  const entityRev = useEntityRegistry.getState().revision
  const cacheKey = `${revision}|${entityRev}`
  if (cacheKey === cachedYeoTreeKey) return cachedYeoTreeItems

  cachedYeoTreeItems = networks.map(n => ({
    id: `yeo:${n.id}`,
    label: `${n.name} (${n.regions.length})`,
    children: n.regions.map(id => {
      const r = regions[id]
      const share = Math.round((r.shares[n.id] ?? 0) * 100)
      const entityIds = regionEntityIds(r)
      const sidedKey = r.structures.length === 1 ? `${r.structures[0]}.${r.side === 'left' ? 'l' : 'r'}` : undefined
      return {
        id: `yeo:${id}`,
        label: `${r.label} (${r.side}) · ${share}%${entityIds.length ? '' : ' · not in the 3D model'}`,
        key: sidedKey,
        entityIds: entityIds.length > 0 ? entityIds : undefined
      }
    })
  }))
  cachedYeoTreeKey = cacheKey
  return cachedYeoTreeItems
}

/** Lazy loader triggered on first pick of the Yeo Explorer tree. */
export async function loadYeoTree(): Promise<ExtensionTreeItem[]> {
  await useYeoStore.getState().load()
  return getYeoTreeItems()
}

/** Reactive revision token so Yeo's Explorer tree updates when 3D entity sources load or swap. */
export function useYeoTreeRevision(): string {
  const yeoRev = useYeoStore(s => s.revision)
  const entityRev = useEntityRegistry(s => s.revision)
  return `${yeoRev}|${entityRev}`
}
