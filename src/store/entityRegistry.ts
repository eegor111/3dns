import { create } from 'zustand'
import { invalidateTreeIndex } from '../utils/treeUtils'
import { rebuildEntityLinks } from './entityLinks'

/**
 * Domain-blind registry for spatial entity hierarchies, 3D model asset URLs,
 * active group visibility, detail-chunk state, and optional tag color palettes.
 *
 * Core ships empty: model/dataset extensions (such as `extensions/datasets/zanatomy`)
 * register their source on activate, push state/palette updates as their controls change,
 * and unregister everything on deactivate.
 */

export type RgbTuple = readonly [number, number, number]

/** Domain-blind surface hints an entity source can declare for special materials (e.g. wet clear dome, clear fluid, dark depth) */
export type EntitySurfaceKind = 'glass' | 'clear' | 'dark-glass'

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
  /** Default visibility rule for a group when the source does not supply `isGroupVisible` */
  isGroupVisibleByDefault?: (group: { id: string; name: string }) => boolean
  /** Current visibility rule for a top-level group, owned by the source extension */
  isGroupVisible?: (group: { id: string; name: string }) => boolean
  /** Whether optional detail chunks should be loaded/shown for this source */
  includeDetail?: boolean
  /** Optional tag-indexed RGB palette (values 0..1) applied to meshes carrying tag attributes */
  tagPalette?: ReadonlyArray<RgbTuple>
  /** Optional per-entity surface material hints (keyed by canonical entity id) */
  entitySurfaces?: Record<string, EntitySurfaceKind>
}

const registeredSources = new Map<string, EntitySourceRegistration>()
const entitySurfacesMap = new Map<string, EntitySurfaceKind>()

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
  /** Bumps whenever entity sources register, unregister, or change active groups/detail mode */
  revision: number
  /** Bumps whenever a source updates its tag color palette (lightweight; no hierarchy rebuild) */
  paletteRevision: number
  /** True when any active source has detail chunks enabled */
  includeDetail: boolean
  /** When true, unloaded/detail items may still have visibility toggled (e.g. dev chunk editing) */
  allowUnloadedToggle: boolean
  setAllowUnloadedToggle: (allow: boolean) => void
}

export const useEntityRegistry = create<EntityRegistryState>((set) => ({
  revision: 0,
  paletteRevision: 0,
  includeDetail: false,
  allowUnloadedToggle: false,
  setAllowUnloadedToggle: (allowUnloadedToggle) => set({ allowUnloadedToggle })
}))

function computeIncludeDetail(): boolean {
  for (const source of registeredSources.values()) {
    if (source.includeDetail) return true
  }
  return false
}

function rebuildRegistry(): void {
  for (const key of Object.keys(systemUrls)) {
    delete systemUrls[key]
  }
  entitySurfacesMap.clear()
  const allGroups: EntityNode[] = []

  for (const source of registeredSources.values()) {
    for (const [k, urls] of Object.entries(source.assetUrls)) {
      systemUrls[k] = urls
    }
    if (source.entitySurfaces) {
      for (const [entityId, surface] of Object.entries(source.entitySurfaces)) {
        entitySurfacesMap.set(entityId, surface)
      }
    }
    allGroups.push(...source.groups)
  }

  hierarchyData.children = allGroups
  invalidateTreeIndex(hierarchyData)
  rebuildEntityLinks(hierarchyData)
  useEntityRegistry.setState(s => ({
    revision: s.revision + 1,
    paletteRevision: s.paletteRevision + 1,
    includeDetail: computeIncludeDetail()
  }))
}

/** Register a dataset/model source's hierarchy groups, 3D asset URLs, and optional palette */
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

/** Update a registered source's active group visibility or detail-chunk flag without rebuilding links */
export function updateEntitySourceState(
  sourceId: string,
  patch: Pick<EntitySourceRegistration, 'isGroupVisible' | 'includeDetail'>
): void {
  const source = registeredSources.get(sourceId)
  if (!source) return
  if (patch.isGroupVisible !== undefined) source.isGroupVisible = patch.isGroupVisible
  if (patch.includeDetail !== undefined) source.includeDetail = patch.includeDetail
  useEntityRegistry.setState(s => ({
    revision: s.revision + 1,
    includeDetail: computeIncludeDetail()
  }))
}

/** Update a registered source's tag palette without rebuilding hierarchy links */
export function updateEntitySourcePalette(
  sourceId: string,
  tagPalette: ReadonlyArray<RgbTuple> | undefined
): void {
  const source = registeredSources.get(sourceId)
  if (!source) return
  source.tagPalette = tagPalette
  useEntityRegistry.setState(s => ({ paletteRevision: s.paletteRevision + 1 }))
}

/** Whether a top-level group is currently visible/loaded according to its owning source */
export const isGroupVisible = (group: { id: string; name: string }): boolean => {
  for (const source of registeredSources.values()) {
    if (source.groups.some(g => g.id === group.id)) {
      if (source.isGroupVisible) return source.isGroupVisible(group)
      return source.isGroupVisibleByDefault ? source.isGroupVisibleByDefault(group) : true
    }
  }
  return true
}

/** Returns the active tag-indexed RGB palette from registered entity sources, if any */
export const getTagPalette = (): ReadonlyArray<RgbTuple> | null => {
  for (const source of registeredSources.values()) {
    if (source.tagPalette) return source.tagPalette
  }
  return null
}

/** Returns an optional surface material hint declared by a source for an entity ID */
export const getEntitySurface = (entityId: string): EntitySurfaceKind | null =>
  entitySurfacesMap.get(entityId) ?? null
