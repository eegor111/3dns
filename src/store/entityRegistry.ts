import { create } from 'zustand'
import { invalidateTreeIndex } from '../utils/treeUtils'
import { rebuildEntityLinks } from './entityLinks'

/**
 * Domain-blind registry for spatial entity hierarchies and 3D model asset URLs.
 *
 * Core ships empty: model/dataset extensions (such as `extensions/datasets/zanatomy`)
 * register their groups and asset URLs on activate and unregister them on deactivate.
 */

export interface EntityNode {
  id: string
  name: string
  type?: string
  structure?: string
  side?: 'left' | 'right'
  chunk?: string
  lock?: string
  locked?: boolean
  center?: [number, number, number]
  radius?: number
  poly_count?: number
  vert_count?: number
  children?: EntityNode[]
}

export interface EntityAssetUrls {
  core?: string
  detail?: string
}

export interface EntitySourceRegistration {
  id: string
  /** Top-level hierarchy groups provided by this source */
  groups: EntityNode[]
  /** Map of normalized group key -> 3D asset chunk URLs */
  assetUrls: Record<string, EntityAssetUrls>
  /** Default visibility rule for a group when the user has not explicitly toggled it */
  isGroupVisibleByDefault?: (group: { id: string; name: string }) => boolean
}

const registeredSources = new Map<string, EntitySourceRegistration>()

/** Shared map of normalized group key -> 3D asset URLs (rebuilt whenever sources change) */
export const systemUrls: Record<string, EntityAssetUrls> = {}

/** Shared root hierarchy tree (mutated in-place and re-indexed whenever sources change) */
export const hierarchyData: { id: string; name: string; type: string; children: EntityNode[] } = {
  id: 'root',
  name: 'Entities',
  type: 'root',
  children: []
}

interface EntityRegistryState {
  /** Bumps whenever entity sources register or unregister so renderers re-sync */
  revision: number
  /** When true, unloaded/detail items may still have visibility toggled (e.g. dev chunk editing) */
  allowUnloadedToggle: boolean
  setAllowUnloadedToggle: (allow: boolean) => void
}

export const useEntityRegistry = create<EntityRegistryState>((set) => ({
  revision: 0,
  allowUnloadedToggle: false,
  setAllowUnloadedToggle: (allowUnloadedToggle) => set({ allowUnloadedToggle })
}))

function rebuildRegistry(): void {
  // Rebuild asset URLs
  for (const key of Object.keys(systemUrls)) {
    delete systemUrls[key]
  }
  const allGroups: EntityNode[] = []

  for (const source of registeredSources.values()) {
    for (const [k, urls] of Object.entries(source.assetUrls)) {
      systemUrls[k] = urls
    }
    allGroups.push(...source.groups)
  }

  hierarchyData.children = allGroups
  invalidateTreeIndex(hierarchyData)
  rebuildEntityLinks(hierarchyData)
  useEntityRegistry.setState(s => ({ revision: s.revision + 1 }))
}

/** Register a dataset/model source's hierarchy groups and 3D asset URLs */
export function registerEntitySource(source: EntitySourceRegistration): void {
  registeredSources.set(source.id, source)
  rebuildRegistry()
}

/** Unregister a previously registered dataset/model source */
export function unregisterEntitySource(sourceId: string): void {
  if (registeredSources.delete(sourceId)) {
    rebuildRegistry()
  }
}

/**
 * Whether a top-level group is visible/loaded.
 * Uses the user's explicit toggle if set; otherwise asks the owning source's default rule
 * (falling back to true if no rule is declared).
 */
export const isSystemVisible = (
  visibleSystems: Record<string, boolean>,
  group: { id: string; name: string }
): boolean => {
  if (visibleSystems[group.id] !== undefined) return visibleSystems[group.id]
  for (const source of registeredSources.values()) {
    if (source.groups.some(g => g.id === group.id)) {
      return source.isGroupVisibleByDefault ? source.isGroupVisibleByDefault(group) : true
    }
  }
  return true
}
