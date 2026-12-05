import type { EntityBreadcrumb, EntityDetailRow, EntityMetadata, ExtensionTreeItem } from '@core/types'
import {
  getEntityIdsByStructure,
  getIdsWithPrefix,
  useCrosswalkStore,
  useEntityRegistry
} from '@core/store'
import {
  getArrangementChildren,
  getArrangementRootSize,
  getArrangementRoots,
  getFmaLabel,
  getFmaRecord,
  getPartsBreadcrumbs,
  isFmaKey,
  useFmaStore
} from './fmaStore'
import type { FmaArrangement } from './types'

const TREE_ID: Record<FmaArrangement, string> = {
  parts: 'fma-parts',
  branches: 'fma-branches',
  tributaries: 'fma-tributaries'
}

const PREDICATE_LABELS: Record<string, string> = {
  regional_part_of: 'regional part',
  constitutional_part_of: 'constitutional part',
  systemic_part_of: 'systemic part',
  part_of: 'part',
  related_part_of: 'related part',
  branch_of: 'branch',
  branch__continuity_: 'branch (continuity)',
  tributary_of: 'tributary'
}

const cachedItems: Record<FmaArrangement, ExtensionTreeItem[]> = {
  parts: [],
  branches: [],
  tributaries: []
}

const cachedRev: Record<FmaArrangement, string> = {
  parts: '',
  branches: '',
  tributaries: ''
}

function hasLinkedMesh(fmaId: string): boolean {
  return getEntityIdsByStructure(fmaId).length > 0
}

function hasFipatMatch(fmaId: string): boolean {
  return (
    getIdsWithPrefix(fmaId, 'TNA', { fallbackToBase: true }).length > 0 ||
    getIdsWithPrefix(fmaId, 'TA2', { fallbackToBase: true }).length > 0
  )
}

function buildHint(fmaId: string, edgeLabels: string[], rootCount?: number): string {
  const parts: string[] = []
  if (edgeLabels.length > 0) {
    parts.push(edgeLabels.join(' / '))
  }
  const rec = getFmaRecord(fmaId)
  if (rec?.la) {
    parts.push(rec.la)
  }
  if (!hasFipatMatch(fmaId)) {
    parts.push('FMA-only')
  }
  parts.push(fmaId)
  if (rootCount !== undefined && rootCount > 1) {
    parts.push(`${rootCount} nodes`)
  }
  return parts.join(' · ')
}

function formatEdgePredicate(sourcePredicate: string): string {
  const [base, via] = sourcePredicate.split('|')
  const label = PREDICATE_LABELS[base] ?? base.replace(/_/g, ' ')
  if (via === 'is_a') return `${label} (via is_a)`
  if (via === 'sides') return `${label} (via left/right)`
  return label
}

const ADULT_HUMAN_BODY_ID = 'FMA:20394'

let subtreeMatchCacheKey = ''
const subtreeMatchCache: Record<FmaArrangement, Map<string, boolean>> = {
  parts: new Map(),
  branches: new Map(),
  tributaries: new Map()
}

function getSubtreeMatchCache(kind: FmaArrangement): Map<string, boolean> {
  const key = `${useFmaStore.getState().revision}|${useCrosswalkStore.getState().revision}|${useEntityRegistry.getState().revision}`
  if (key !== subtreeMatchCacheKey) {
    subtreeMatchCacheKey = key
    subtreeMatchCache.parts.clear()
    subtreeMatchCache.branches.clear()
    subtreeMatchCache.tributaries.clear()
  }
  return subtreeMatchCache[kind]
}

function hasLinkedMeshInSubtree(
  kind: FmaArrangement,
  fmaId: string,
  visiting = new Set<string>()
): boolean {
  const cache = getSubtreeMatchCache(kind)
  const cached = cache.get(fmaId)
  if (cached !== undefined) return cached
  if (visiting.has(fmaId)) return false

  if (hasLinkedMesh(fmaId)) {
    cache.set(fmaId, true)
    return true
  }

  visiting.add(fmaId)
  let found = false
  for (const edge of getArrangementChildren(kind, fmaId)) {
    if (hasLinkedMeshInSubtree(kind, edge.childId, visiting)) {
      found = true
      break
    }
  }
  visiting.delete(fmaId)
  cache.set(fmaId, found)
  return found
}

/** Every entity linked to this FMA id or anything below it in one arrangement (cached per data revision) */
const subtreeIdsCache: Record<FmaArrangement, Map<string, string[]>> = {
  parts: new Map(),
  branches: new Map(),
  tributaries: new Map()
}
let subtreeIdsCacheKey = ''

function collectSubtreeEntityIds(kind: FmaArrangement, rootId: string): string[] {
  const key = `${useFmaStore.getState().revision}|${useCrosswalkStore.getState().revision}|${useEntityRegistry.getState().revision}`
  if (key !== subtreeIdsCacheKey) {
    subtreeIdsCacheKey = key
    subtreeIdsCache.parts.clear()
    subtreeIdsCache.branches.clear()
    subtreeIdsCache.tributaries.clear()
  }
  const cached = subtreeIdsCache[kind].get(rootId)
  if (cached) return cached

  const found = new Set<string>()
  const seen = new Set<string>([rootId])
  const stack = [rootId]
  while (stack.length > 0) {
    const id = stack.pop() as string
    for (const entityId of getEntityIdsByStructure(id)) found.add(entityId)
    for (const edge of getArrangementChildren(kind, id)) {
      if (!seen.has(edge.childId)) {
        seen.add(edge.childId)
        stack.push(edge.childId)
      }
    }
  }
  const ids = Array.from(found)
  subtreeIdsCache[kind].set(rootId, ids)
  return ids
}

function buildLazyItem(
  kind: FmaArrangement,
  fmaId: string,
  path: string[],
  ancestors: Set<string>,
  edgeLabels: string[],
  rootSize?: number
): ExtensionTreeItem {
  const treeId = TREE_ID[kind]
  const rawChildren = getArrangementChildren(kind, fmaId)

  // Deduplicate multi-edge children while filtering out cycles on the active path
  const deduped = new Map<string, string[]>()
  for (const edge of rawChildren) {
    if (ancestors.has(edge.childId)) continue
    const label = formatEdgePredicate(edge.sourcePredicate)
    const existing = deduped.get(edge.childId)
    if (existing) {
      if (!existing.includes(label)) existing.push(label)
    } else {
      deduped.set(edge.childId, [label])
    }
  }

  const hasChildren = deduped.size > 0
  const dimUnmatched = useFmaStore.getState().dimUnmatched
  const matched = hasLinkedMesh(fmaId) || (hasChildren && hasLinkedMeshInSubtree(kind, fmaId))

  const item: ExtensionTreeItem = {
    id: `${treeId}:${path.join('/')}`,
    label: getFmaLabel(fmaId),
    key: fmaId,
    kind: hasChildren ? 'group' : 'leaf',
    hasChildren,
    unloaded: dimUnmatched && !matched ? true : undefined,
    hint: buildHint(fmaId, edgeLabels, rootSize),
    subtreeEntityIds: hasChildren ? () => collectSubtreeEntityIds(kind, fmaId) : undefined
  }

  if (hasChildren) {
    item.loadChildren = async () => {
      const nextAncestors = new Set(ancestors)
      nextAncestors.add(fmaId)
      const entries = Array.from(deduped.entries()).map(([childId, labels]) => ({
        childId,
        labels,
        name: getFmaLabel(childId)
      }))
      entries.sort((a, b) => a.name.localeCompare(b.name))
      return entries.map(({ childId, labels }) => {
        const nextPath = [...path, childId]
        const childAncestors = new Set(nextAncestors)
        childAncestors.add(childId)
        return buildLazyItem(kind, childId, nextPath, childAncestors, labels)
      })
    }
  }

  return item
}

function getArrangementItems(kind: FmaArrangement): ExtensionTreeItem[] {
  const { status, revision, dimUnmatched, hideSmallRoots } = useFmaStore.getState()
  if (status !== 'ready') return []

  const entityRev = useEntityRegistry.getState().revision
  const cwRev = useCrosswalkStore.getState().revision
  const cacheKey = `${revision}|${entityRev}|${cwRev}|${dimUnmatched}|${hideSmallRoots}`
  if (cacheKey === cachedRev[kind]) return cachedItems[kind]

  const roots = getArrangementRoots(kind, hideSmallRoots)
  const toItem = (rootId: string) => {
    const ancestors = new Set<string>([rootId])
    const size = getArrangementRootSize(kind, rootId)
    return buildLazyItem(kind, rootId, [rootId], ancestors, [], size)
  }

  let items: ExtensionTreeItem[]
  if (kind === 'parts' && roots.includes(ADULT_HUMAN_BODY_ID)) {
    // One real root (the body). Everything FMA never connects to the body goes into one group
    // at the bottom, so its gaps are visible instead of crowding the top level.
    const unplaced = roots.filter(id => id !== ADULT_HUMAN_BODY_ID)
    items = [toItem(ADULT_HUMAN_BODY_ID)]
    if (unplaced.length > 0) {
      items.push({
        id: `${TREE_ID.parts}:unplaced`,
        label: 'Not placed in the body by FMA',
        kind: 'group',
        hasChildren: true,
        hint: `${unplaced.length} groups FMA does not connect to Adult human body`,
        loadChildren: async () => unplaced.map(toItem)
      })
    }
  } else {
    items = roots.map(toItem)
  }

  cachedItems[kind] = items
  cachedRev[kind] = cacheKey
  return items
}

export const getPartsTreeItems = () => getArrangementItems('parts')
export const getBranchesTreeItems = () => getArrangementItems('branches')
export const getTributariesTreeItems = () => getArrangementItems('tributaries')

async function loadArrangementTree(kind: FmaArrangement): Promise<ExtensionTreeItem[]> {
  await useFmaStore.getState().load()
  return getArrangementItems(kind)
}

export const loadPartsTree = () => loadArrangementTree('parts')
export const loadBranchesTree = () => loadArrangementTree('branches')
export const loadTributariesTree = () => loadArrangementTree('tributaries')

/** Reactive revision token for all FMA Explorer trees. */
export function useFmaTreeRevision(): string {
  const fmaRev = useFmaStore(s => s.revision)
  const entityRev = useEntityRegistry(s => s.revision)
  const cwRev = useCrosswalkStore(s => s.revision)
  return `${fmaRev}|${entityRev}|${cwRev}`
}

/**
 * Fallback metadata resolver for native `FMA:<id>` selections when FIPAT has no matching label
 * (or while FMA is still loading).
 */
export function resolveFmaEntity(entityId: string): EntityMetadata | null {
  if (!isFmaKey(entityId)) return null
  const status = useFmaStore.getState().status
  if (status === 'idle') {
    void useFmaStore.getState().load()
  }

  const rec = getFmaRecord(entityId)
  if (!rec) {
    return {
      id: entityId,
      label: entityId,
      key: entityId
    }
  }

  const breadcrumbs: EntityBreadcrumb[] = getPartsBreadcrumbs(entityId)
  const details: EntityDetailRow[] = [
    { label: 'FMA ID', value: entityId, devOnly: true }
  ]
  if (rec.ta98?.length) {
    details.push({ label: 'TA98', value: rec.ta98.join(', ') })
  }
  if (rec.lat) {
    details.push({ label: 'Laterality', value: rec.lat })
  }

  return {
    id: entityId,
    label: rec.en,
    key: entityId,
    breadcrumbs,
    details
  }
}
