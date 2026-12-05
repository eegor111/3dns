import { useEffect } from 'react'
import { useCrosswalkStore, useEntityRegistry } from '@core/store'
import type {
  EntityBreadcrumb,
  EntityDetailRow,
  EntityMetadata,
  ExtensionTreeItem,
} from '@core/types'
import type { UberonArrangementId } from './types'
import {
  findUberonEntityIds,
  formatUberonLabel,
  getUberonArrangementChildren,
  getUberonArrangementRoots,
  getUberonEntry,
  getUberonPartsBreadcrumb,
  isUberonInheritedEdge,
  resolveUberonKeyForEntity,
  useUberonStore,
} from './uberonStore'

let subtreeMatchCacheKey = ''
const subtreeMatchCache: Record<UberonArrangementId, Map<string, boolean>> = {
  parts: new Map(),
  development: new Map(),
}

function getSubtreeMatchCache(arrangementId: UberonArrangementId): Map<string, boolean> {
  const key = `${useUberonStore.getState().revision}|${useCrosswalkStore.getState().revision}|${useEntityRegistry.getState().revision}`
  if (key !== subtreeMatchCacheKey) {
    subtreeMatchCacheKey = key
    subtreeMatchCache.parts.clear()
    subtreeMatchCache.development.clear()
  }
  return subtreeMatchCache[arrangementId]
}

function hasMatchedInSubtree(
  arrangementId: UberonArrangementId,
  uberonId: string,
  visiting = new Set<string>()
): boolean {
  const cache = getSubtreeMatchCache(arrangementId)
  const cached = cache.get(uberonId)
  if (cached !== undefined) return cached
  if (visiting.has(uberonId)) return false

  if (findUberonEntityIds(uberonId).length > 0) {
    cache.set(uberonId, true)
    return true
  }

  visiting.add(uberonId)
  const children = getUberonArrangementChildren(arrangementId, uberonId)
  let found = false
  for (const cid of children) {
    if (hasMatchedInSubtree(arrangementId, cid, visiting)) {
      found = true
      break
    }
  }
  visiting.delete(uberonId)
  cache.set(uberonId, found)
  return found
}

/** Every entity linked to this UBERON id or anything below it in one arrangement (cached per data revision) */
const subtreeIdsCache: Record<UberonArrangementId, Map<string, string[]>> = {
  parts: new Map(),
  development: new Map(),
}
let subtreeIdsCacheKey = ''

function collectSubtreeEntityIds(arrangementId: UberonArrangementId, rootId: string): string[] {
  const key = `${useUberonStore.getState().revision}|${useCrosswalkStore.getState().revision}|${useEntityRegistry.getState().revision}`
  if (key !== subtreeIdsCacheKey) {
    subtreeIdsCacheKey = key
    subtreeIdsCache.parts.clear()
    subtreeIdsCache.development.clear()
  }
  const cached = subtreeIdsCache[arrangementId].get(rootId)
  if (cached) return cached

  const found = new Set<string>()
  const seen = new Set<string>([rootId])
  const stack = [rootId]
  while (stack.length > 0) {
    const id = stack.pop() as string
    for (const entityId of findUberonEntityIds(id)) found.add(entityId)
    for (const childId of getUberonArrangementChildren(arrangementId, id)) {
      if (!seen.has(childId)) {
        seen.add(childId)
        stack.push(childId)
      }
    }
  }
  const ids = Array.from(found)
  subtreeIdsCache[arrangementId].set(rootId, ids)
  return ids
}

/** Subscribe Explorer trees to UBERON, crosswalk, and 3D entity source readiness. */
export function useUberonTreeRevision(): number {
  const status = useUberonStore(s => s.status)
  const revision = useUberonStore(s => s.revision)
  const dimUnmatched = useUberonStore(s => s.dimUnmatched)
  const hideSmallRoots = useUberonStore(s => s.hideSmallRoots)
  const load = useUberonStore(s => s.load)
  const crosswalkRev = useCrosswalkStore(s => s.revision)
  const entityRev = useEntityRegistry(s => s.revision)

  useEffect(() => {
    if (status === 'idle') void load()
  }, [status, load])

  const loadTag = status === 'ready' ? 1 : 0
  const dimTag = dimUnmatched ? 2 : 0
  const hideTag = hideSmallRoots ? 4 : 0
  return revision * 16 + crosswalkRev * 1000 + entityRev * 100000 + loadTag + dimTag + hideTag
}

function toTreeItem(
  arrangementId: UberonArrangementId,
  uberonId: string,
  parentId: string | null,
  path: readonly string[],
  ancestors: ReadonlySet<string>,
  dimUnmatched: boolean
): ExtensionTreeItem {
  const rawChildren = getUberonArrangementChildren(arrangementId, uberonId)
  const safeChildren = rawChildren.filter(cid => !ancestors.has(cid))
  const hasChildren = safeChildren.length > 0
  const entityIds = findUberonEntityIds(uberonId)
  const inherited = isUberonInheritedEdge(arrangementId, parentId, uberonId)
  const hasAnyMesh = entityIds.length > 0 || (hasChildren && hasMatchedInSubtree(arrangementId, uberonId))

  return {
    id: `${arrangementId}:${path.join('/')}`,
    label: formatUberonLabel(uberonId),
    key: uberonId,
    entityIds: entityIds.length > 0 ? entityIds : undefined,
    kind: hasChildren ? 'group' : 'leaf',
    hasChildren,
    unloaded: dimUnmatched && !hasAnyMesh,
    hint: inherited ? `${uberonId} · via is_a` : uberonId,
    subtreeEntityIds: hasChildren ? () => collectSubtreeEntityIds(arrangementId, uberonId) : undefined,
    loadChildren: hasChildren
      ? async () => {
          const nextAncestors = new Set(ancestors)
          nextAncestors.add(uberonId)
          return safeChildren.map(cid =>
            toTreeItem(arrangementId, cid, uberonId, [...path, cid], nextAncestors, dimUnmatched)
          )
        }
      : undefined,
  }
}

export function buildUberonArrangementRoots(
  arrangementId: UberonArrangementId
): ExtensionTreeItem[] {
  const { status, hideSmallRoots, dimUnmatched } = useUberonStore.getState()
  if (status !== 'ready') return []

  const roots = getUberonArrangementRoots(arrangementId, hideSmallRoots)
  return roots.map(root =>
    toTreeItem(arrangementId, root.id, null, [root.id], new Set([root.id]), dimUnmatched)
  )
}

/** Lazy loader triggered on first pick of the UBERON Parts Explorer tree. */
export async function loadPartsExplorerTree(): Promise<ExtensionTreeItem[]> {
  await useUberonStore.getState().load()
  return buildUberonArrangementRoots('parts')
}

/** Lazy loader triggered on first pick of the UBERON Development Explorer tree. */
export async function loadDevelopmentExplorerTree(): Promise<ExtensionTreeItem[]> {
  await useUberonStore.getState().load()
  return buildUberonArrangementRoots('development')
}

/**
 * Fallback metadata resolver for UBERON CURIEs (e.g. clicking an unmapped ontology
 * node in the Explorer tree or following an anatomical relation in Inspector).
 */
export function resolveUberonEntity(entityId: string): EntityMetadata | null {
  if (!entityId.startsWith('UBERON:')) return null

  const { status, load } = useUberonStore.getState()
  if (status === 'idle') {
    void load()
    return { id: entityId, label: entityId, key: entityId }
  }
  if (status !== 'ready') {
    return { id: entityId, label: entityId, key: entityId }
  }

  const resolved = resolveUberonKeyForEntity(entityId)
  const lookupId = resolved?.uberonId ?? entityId
  const entry = getUberonEntry(lookupId)
  if (!entry) {
    return { id: entityId, label: entityId, key: entityId }
  }

  const details: EntityDetailRow[] = [
    { label: 'Canonical key', value: lookupId, devOnly: true },
  ]
  if (entry.la) details.push({ label: 'Latin', value: entry.la })
  if (entry.subsets?.includes('human_reference_atlas')) {
    details.push({ label: 'Atlas subset', value: 'Human Reference Atlas (HRA)' })
  }
  if (entry.fma && entry.fma.length > 0) {
    details.push({ label: 'FMA', value: entry.fma.slice(0, 4).join(', '), devOnly: true })
  }
  if (entry.neuronames && entry.neuronames.length > 0) {
    details.push({ label: 'NeuroNames', value: entry.neuronames.slice(0, 4).join(', '), devOnly: true })
  }

  const breadcrumbs: EntityBreadcrumb[] = getUberonPartsBreadcrumb(lookupId)
  const sideSuffix =
    resolved?.side === 'left' ? ' (left)' : resolved?.side === 'right' ? ' (right)' : ''

  return {
    id: entityId,
    label: `${formatUberonLabel(lookupId)}${sideSuffix}`,
    key: entityId,
    breadcrumbs,
    details,
  }
}
