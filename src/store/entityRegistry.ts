import { create } from 'zustand'
import { invalidateTreeIndex } from '../utils/treeUtils'
import { rebuildEntityLinks } from './entityLinks'

/**
 * Domain-blind registry of entity sources: datasets that bring a hierarchy and, optionally,
 * model files that draw it.
 *
 * The source decides everything about itself (which files to load right now, which entities
 * are switched off, how vertices are coloured). Viewers only follow what is declared here,
 * so they never need to know a source's own concepts (body systems, fidelity levels, chunks).
 *
 * Core ships empty: a source registers on activate, pushes updates as its controls change
 * (`updateEntitySource`), and unregisters on deactivate.
 */

export type RgbTuple = readonly [number, number, number]

/** Domain-blind surface hints a source can declare for special materials */
export type EntitySurfaceKind = 'glass' | 'clear' | 'dark-glass'

/** One node of a source's hierarchy. Sources may extend it with their own fields. */
export interface EntityNode {
  id: string
  name: string
  type?: string
  structure?: string
  side?: 'left' | 'right'
  center?: [number, number, number]
  radius?: number
  children?: EntityNode[]
}

/** A model file the source wants drawn right now */
export interface EntityFile {
  url: string
  /** Entity this file draws as a whole (e.g. its top-level group); hiding that entity hides the file */
  entityId?: string
}

/** Per-vertex colouring: an integer vertex attribute indexes into a colour table */
export interface EntityVertexColors {
  /** Attribute name as written in the model file (e.g. `_TISSUE_ID`) */
  attribute: string
  /** Index → linear RGB (0..1) */
  table: ReadonlyArray<RgbTuple>
}

export interface EntitySourceRegistration {
  id: string
  /** Top-level hierarchy groups provided by this source */
  groups: EntityNode[]
  /** Model files to load right now; the source decides (what is switched on, at which fidelity) */
  files?: EntityFile[]
  /** Entities that exist but are not available right now (not loaded): drawn hidden, greyed in lists */
  inactiveIds?: ReadonlySet<string>
  /** Let users toggle the visibility of inactive entities anyway (e.g. while editing the source) */
  inactiveTogglable?: boolean
  /** Optional per-vertex colouring for this source's meshes */
  vertexColors?: EntityVertexColors
  /** Optional per-entity surface material hints (keyed by entity id) */
  entitySurfaces?: Record<string, EntitySurfaceKind>
}

/** Fields a source may change after registering */
export type EntitySourcePatch = Partial<Omit<EntitySourceRegistration, 'id'>>

/** A file to draw, with the source that owns it */
export interface ActiveEntityFile extends EntityFile {
  sourceId: string
}

const registeredSources = new Map<string, EntitySourceRegistration>()
const entitySurfacesMap = new Map<string, EntitySurfaceKind>()
const entitySourceMap = new Map<string, string>()
const EMPTY_FILES: ActiveEntityFile[] = []
let activeFiles: ActiveEntityFile[] = EMPTY_FILES
/** Entities inside a file that is being drawn right now */
let drawnIds = new Set<string>()

/** Shared root hierarchy tree (mutated in-place and re-indexed whenever sources change) */
export const hierarchyData: { id: string; name: string; type: string; children: EntityNode[] } = {
  id: 'root',
  name: 'Entities',
  type: 'root',
  children: []
}

interface EntityRegistryState {
  /** Bumps whenever sources register, unregister, or change their hierarchy or files */
  revision: number
  /** Bumps whenever any source changes its inactive set (lightweight; no hierarchy rebuild) */
  inactiveRevision: number
  /** Bumps whenever any source changes its vertex colours (lightweight; no hierarchy rebuild) */
  paletteRevision: number
}

export const useEntityRegistry = create<EntityRegistryState>(() => ({
  revision: 0,
  inactiveRevision: 0,
  paletteRevision: 0
}))

function rebuildFiles(): void {
  const next: ActiveEntityFile[] = []
  for (const source of registeredSources.values()) {
    for (const file of source.files ?? []) next.push({ ...file, sourceId: source.id })
  }
  activeFiles = next.length ? next : EMPTY_FILES
}

function rebuildHierarchy(): void {
  entitySurfacesMap.clear()
  entitySourceMap.clear()
  const allGroups: EntityNode[] = []

  for (const source of registeredSources.values()) {
    for (const [entityId, surface] of Object.entries(source.entitySurfaces ?? {})) {
      entitySurfacesMap.set(entityId, surface)
    }
    const claim = (n: EntityNode) => {
      entitySourceMap.set(n.id, source.id)
      n.children?.forEach(claim)
    }
    source.groups.forEach(claim)
    allGroups.push(...source.groups)
  }

  hierarchyData.children = allGroups
  invalidateTreeIndex(hierarchyData)
  rebuildEntityLinks(hierarchyData)
}

/** Which entities sit inside a file being drawn: everything under a file's `entityId`, or the whole source for files without one */
function rebuildDrawn(): void {
  const next = new Set<string>()
  for (const source of registeredSources.values()) {
    const files = source.files ?? []
    const wholeSource = files.some(f => !f.entityId)
    const roots = new Set(files.map(f => f.entityId))
    const walk = (n: EntityNode, inside: boolean) => {
      const drawn = inside || wholeSource || roots.has(n.id)
      if (drawn) next.add(n.id)
      n.children?.forEach(c => walk(c, drawn))
    }
    source.groups.forEach(g => walk(g, false))
  }
  drawnIds = next
}

function bumpAll(): void {
  useEntityRegistry.setState(s => ({
    revision: s.revision + 1,
    inactiveRevision: s.inactiveRevision + 1,
    paletteRevision: s.paletteRevision + 1
  }))
}

/** Register a source's hierarchy and everything it declares about it */
export function registerEntitySource(source: EntitySourceRegistration): void {
  registeredSources.set(source.id, { ...source })
  rebuildHierarchy()
  rebuildFiles()
  rebuildDrawn()
  bumpAll()
}

/** Unregister a previously registered source */
export function unregisterEntitySource(sourceId: string): void {
  if (!registeredSources.delete(sourceId)) return
  rebuildHierarchy()
  rebuildFiles()
  rebuildDrawn()
  bumpAll()
}

/** Change what a registered source declares; only the affected parts are rebuilt */
export function updateEntitySource(sourceId: string, patch: EntitySourcePatch): void {
  const source = registeredSources.get(sourceId)
  if (!source) return
  Object.assign(source, patch)

  const hierarchyChanged = 'groups' in patch || 'entitySurfaces' in patch
  if (hierarchyChanged) rebuildHierarchy()
  if ('files' in patch) rebuildFiles()
  if (hierarchyChanged || 'files' in patch) rebuildDrawn()

  useEntityRegistry.setState(s => ({
    revision: hierarchyChanged || 'files' in patch ? s.revision + 1 : s.revision,
    inactiveRevision: 'inactiveIds' in patch || 'inactiveTogglable' in patch ? s.inactiveRevision + 1 : s.inactiveRevision,
    paletteRevision: 'vertexColors' in patch ? s.paletteRevision + 1 : s.paletteRevision
  }))
}

/** Every model file any source wants drawn right now (stable array between changes) */
export const getActiveEntityFiles = (): ReadonlyArray<ActiveEntityFile> => activeFiles

/** Id of the source whose hierarchy contains this entity, if any */
export const getEntitySourceId = (entityId: string): string | null =>
  entitySourceMap.get(entityId) ?? null

/** True when the entity's source says it is not available right now */
export const isEntityInactive = (entityId: string): boolean => {
  const sourceId = entitySourceMap.get(entityId)
  if (!sourceId) return false
  return registeredSources.get(sourceId)?.inactiveIds?.has(entityId) ?? false
}

/**
 * Whether an entity can be seen right now:
 * - `drawn`: its file is loaded
 * - `off`: it exists, but its file isn't loaded (e.g. its group was switched off); the user can turn it on
 * - `unavailable`: its source says it can't be drawn now (e.g. its file isn't shipped)
 * `null` for ids no source knows.
 */
export type EntityAvailability = 'drawn' | 'off' | 'unavailable'
export const getEntityAvailability = (entityId: string): EntityAvailability | null => {
  if (!entitySourceMap.has(entityId)) return null
  if (isEntityInactive(entityId) && !isInactiveTogglable(entityId)) return 'unavailable'
  return drawnIds.has(entityId) ? 'drawn' : 'off'
}

/** True when the entity's source lets users toggle inactive entities anyway */
export const isInactiveTogglable = (entityId: string): boolean => {
  const sourceId = entitySourceMap.get(entityId)
  return Boolean(sourceId && registeredSources.get(sourceId)?.inactiveTogglable)
}

/** The vertex colouring a source declared, if any */
export const getSourceVertexColors = (sourceId: string): EntityVertexColors | null =>
  registeredSources.get(sourceId)?.vertexColors ?? null

/** Optional surface material hint declared by a source for an entity id */
export const getEntitySurface = (entityId: string): EntitySurfaceKind | null =>
  entitySurfacesMap.get(entityId) ?? null
