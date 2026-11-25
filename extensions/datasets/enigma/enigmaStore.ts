import { create } from 'zustand'
import type { EntityNode, ExtensionTreeItem } from '@core/types'
import { findNodeAndPath, getEntityIdsByStructure, hierarchyData, useEntityRegistry } from '@core/store'

/**
 * ENIGMA extension bundle (bundles/enigma/). Data: `public/data/enigma/`, built by
 * `bundles/enigma/scripts/build.py` from the ENIGMA Toolbox normative connectome.
 *
 * One source only: connection strengths between 82 brain regions anchored purely to
 * canonical FIPAT keys (`TNA:` / `TA2:`). 3D meshes are resolved dynamically at runtime.
 */

export interface EnigmaNode {
  id: string
  label: string
  enigma_id: string
  type: 'cortical' | 'subcortical'
  hemisphere: 'left' | 'right' | 'midline'
  /** Canonical FIPAT structure keys (TNA:/TA2:) from bundles/enigma/inputs/regions.json */
  structures: string[]
  /** How well the FIPAT structure covers the ENIGMA region */
  match: 'exact' | 'approximate' | 'broader' | 'none'
  /** Canonical MNI fallback center/radius when no 3D mesh is registered */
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
  revision: number
  load: () => Promise<void>
}

const FIPAT_KEY_RE = /^(TNA|TA2):\d+(?:\.[lr])?$/
const dataUrl = (path: string) => `${import.meta.env.BASE_URL}data/enigma/${path}`

export const useEnigmaStore = create<EnigmaState>((set, get) => ({
  status: 'idle',
  nodes: [],
  edges: [],
  percentile: null,
  revision: 0,
  load: async () => {
    if (get().status !== 'idle') return
    set({ status: 'loading' })
    try {
      const manifest = await fetch(dataUrl('manifest.json')).then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      const graph = await fetch(dataUrl(manifest.default_file ?? 'graph.json')).then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      set(s => ({
        status: 'ready',
        nodes: graph.nodes ?? [],
        edges: graph.edges ?? [],
        percentile: graph.metadata?.percentile ?? null,
        revision: s.revision + 1
      }))
    } catch (e) {
      console.warn('ENIGMA data failed to load:', e)
      set({ status: 'error' })
    }
  }
}))

/** Collect descendant mesh IDs on `side` under a folder entity node (e.g. Insula folder). */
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

/** Resolve all currently registered 3D mesh IDs for an ENIGMA region via its canonical FIPAT keys. */
export function enigmaNodeEntityIds(node: EnigmaNode): string[] {
  const side = node.hemisphere === 'left' || node.hemisphere === 'right' ? node.hemisphere : undefined
  const found = new Set<string>()
  for (const key of node.structures) {
    const direct = getEntityIdsByStructure(key, side)
    if (direct.length > 0) {
      for (const id of direct) found.add(id)
      continue
    }
    if (side) {
      for (const groupId of getEntityIdsByStructure(key)) {
        for (const meshId of collectMeshesOnSide(groupId, side)) {
          found.add(meshId)
        }
      }
    }
  }
  return Array.from(found).sort()
}

/** Compute bounding sphere for an ENIGMA region from its resolved 3D meshes (falling back to canonical MNI center). */
export function enigmaNodeBounds(node: EnigmaNode): { center: [number, number, number]; radius: number } {
  const ids = enigmaNodeEntityIds(node)
  const spheres: { center: [number, number, number]; radius: number }[] = []
  for (const id of ids) {
    const entity = findNodeAndPath(hierarchyData, id)?.node as EntityNode | undefined
    if (entity?.center) {
      spheres.push({ center: entity.center, radius: entity.radius || 0.02 })
    }
  }
  if (spheres.length === 0) {
    return { center: node.center, radius: node.radius || 0.05 }
  }
  const cx = spheres.reduce((s, b) => s + b.center[0], 0) / spheres.length
  const cy = spheres.reduce((s, b) => s + b.center[1], 0) / spheres.length
  const cz = spheres.reduce((s, b) => s + b.center[2], 0) / spheres.length
  let radius = 0
  for (const b of spheres) {
    const dist = Math.hypot(cx - b.center[0], cy - b.center[1], cz - b.center[2]) + b.radius
    if (dist > radius) radius = dist
  }
  return { center: [cx, cy, cz], radius: radius || 0.05 }
}

/** The region whose canonical FIPAT structure keys (or ID) match this selected entity, if any. */
export function findEnigmaNode(nodes: EnigmaNode[], entityId: string | null): EnigmaNode | undefined {
  if (!entityId) return undefined
  const directId = nodes.find(n => n.id === entityId)
  if (directId) return directId

  let key: string | undefined
  let side: 'left' | 'right' | undefined
  if (FIPAT_KEY_RE.test(entityId)) {
    side = entityId.endsWith('.l') ? 'left' : entityId.endsWith('.r') ? 'right' : undefined
    key = side ? entityId.slice(0, -2) : entityId
  } else {
    const info = findNodeAndPath(hierarchyData, entityId)
    const entity = info?.node
    side = entity?.side as 'left' | 'right' | undefined
    key = entity?.structure as string | undefined
    if (!key && info?.path) {
      for (let i = info.path.length - 1; i >= 1; i--) {
        const ancKey = info.path[i]?.structure
        if (typeof ancKey === 'string' && ancKey) {
          key = ancKey
          break
        }
      }
    }
  }
  if (!key) return undefined
  return nodes.find(n => n.structures.includes(key!) && (!side || n.hemisphere === side))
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

let cachedEnigmaTreeKey = ''
let cachedEnigmaTreeItems: ExtensionTreeItem[] = []

/** Build the ENIGMA Explorer browse tree (Cortex / Subcortical), resolving 3D meshes dynamically via FIPAT keys. */
export function getEnigmaTreeItems(): ExtensionTreeItem[] {
  const { nodes, revision } = useEnigmaStore.getState()
  const entityRev = useEntityRegistry.getState().revision
  const cacheKey = `${revision}|${entityRev}`
  if (cacheKey === cachedEnigmaTreeKey) return cachedEnigmaTreeItems

  const group = (type: EnigmaNode['type'], label: string): ExtensionTreeItem => {
    const members = nodes
      .filter(n => n.type === type)
      .map(n => ({ n, label: enigmaRegionLabel(n) }))
      .sort((a, b) => a.label.localeCompare(b.label))
    return {
      id: `enigma:${type}`,
      label: `${label} (${members.length})`,
      children: members.map(({ n, label: itemLabel }) => {
        const entityIds = enigmaNodeEntityIds(n)
        const suffix = n.hemisphere === 'left' ? '.l' : n.hemisphere === 'right' ? '.r' : ''
        const sidedKey = n.structures.length === 1 ? `${n.structures[0]}${suffix}` : undefined
        return {
          id: `enigma:${n.id}`,
          label: entityIds.length ? itemLabel : `${itemLabel} · not in the 3D model`,
          key: sidedKey,
          entityIds: entityIds.length > 0 ? entityIds : undefined
        }
      })
    }
  }

  cachedEnigmaTreeItems = [group('cortical', 'Cortex'), group('subcortical', 'Deep (subcortical) regions')]
  cachedEnigmaTreeKey = cacheKey
  return cachedEnigmaTreeItems
}

/** Lazy loader triggered on first pick of the ENIGMA Explorer tree. */
export async function loadEnigmaTree(): Promise<ExtensionTreeItem[]> {
  await useEnigmaStore.getState().load()
  return getEnigmaTreeItems()
}

/** Reactive revision token so ENIGMA's Explorer tree updates when 3D models load or swap. */
export function useEnigmaTreeRevision(): string {
  const enigmaRev = useEnigmaStore(s => s.revision)
  const entityRev = useEntityRegistry(s => s.revision)
  return `${enigmaRev}|${entityRev}`
}
