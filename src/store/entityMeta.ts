import { create } from 'zustand'
import type { EntityBreadcrumb, EntityDetailRow, EntityMetadata, EntityResolveContext, ExtensionManifest, ExtensionTreeItem } from '../types/engine'
import { hierarchyData } from './entityRegistry'
import { findNodeAndPath } from '../utils/treeUtils'

const CURIE_RE = /^[A-Za-z0-9_-]+:.+$/

/** Bumped when any extension's `resolveEntity` data changes (e.g. finished loading). */
export const useEntityMetaStore = create<{ revision: number }>(() => ({ revision: 0 }))

/** Tell Core that resolved entity metadata may have changed, so hosts re-resolve. */
export function invalidateEntityMetadata(): void {
  useEntityMetaStore.setState(s => ({ revision: s.revision + 1 }))
}

/**
 * Resolve the canonical key for any selected entity ID or direct CURIE key,
 * appending `.l` / `.r` when a hierarchy node declares a side.
 */
export function resolveEntityKey(entityId: string | null | undefined): string | null {
  if (!entityId) return null
  const node = findNodeAndPath(hierarchyData, entityId)?.node
  const structKey = typeof node?.structure === 'string' ? node.structure : ''
  if (structKey) {
    const suffix = node?.side === 'left' ? '.l' : node?.side === 'right' ? '.r' : ''
    return structKey + suffix
  }
  return CURIE_RE.test(entityId) ? entityId : null
}

/**
 * Searches a tree of `ExtensionTreeItem`s for an item matching `entityId`
 * (by `id`, `key`, or `entityIds`) and returns it along with its ancestor trail.
 */
function findInTreeItems(
  items: ExtensionTreeItem[],
  entityId: string,
  ancestors: EntityBreadcrumb[] = []
): { item: ExtensionTreeItem; breadcrumbs: EntityBreadcrumb[] } | null {
  for (const item of items) {
    const matches =
      item.id === entityId ||
      item.key === entityId ||
      Boolean(item.entityIds?.includes(entityId))

    if (matches) {
      return { item, breadcrumbs: ancestors }
    }

    if (item.children && item.children.length > 0) {
      const nextAncestors: EntityBreadcrumb[] = [
        ...ancestors,
        { id: item.entityIds?.[0] ?? item.key ?? item.id, label: item.label }
      ]
      const found = findInTreeItems(item.children, entityId, nextAncestors)
      if (found) return found
    }
  }
  return null
}

/**
 * Resolves display metadata (label, breadcrumbs, bounds, optional details) for ANY
 * selected ID/key across all active extensions — never tied to a single dataset.
 *
 * Resolution order:
 * 1. Active extensions that implement `resolveEntity(entityId)`, sorted by
 *    `resolveEntityPriority`. The first result names the entity (label, subtitle,
 *    breadcrumbs); `bounds` come from the first result that has them; dev
 *    `details` are combined.
 * 2. Loaded or static `explorerTrees` items matching `id`, `key`, or `entityIds`.
 * 3. Graceful fallback `{ id: entityId, label: entityId }` so Inspector never goes blank.
 */
export function resolveEntityMetadata(
  entityId: string | null,
  activeExtensions: ExtensionManifest[],
  loadedTrees?: Record<string, ExtensionTreeItem[]>,
  context?: EntityResolveContext
): EntityMetadata | null {
  if (!entityId) return null

  // 1. Dedicated metadata resolvers contributed by active extensions
  const results = activeExtensions
    .filter(ext => ext.resolveEntity)
    .sort((a, b) => (a.resolveEntityPriority ?? 0) - (b.resolveEntityPriority ?? 0))
    .map(ext => ext.resolveEntity!(entityId, context))
    .filter((meta): meta is EntityMetadata => Boolean(meta))
  if (results.length > 0) {
    const [primary] = results
    const details: EntityDetailRow[] = []
    const seenLabels = new Set<string>()
    for (const row of results.flatMap(r => r.details ?? [])) {
      if (seenLabels.has(row.label)) continue
      seenLabels.add(row.label)
      details.push(row)
    }
    return {
      ...primary,
      key: primary.key ?? results.find(r => r.key)?.key,
      bounds: primary.bounds ?? results.find(r => r.bounds)?.bounds,
      details: details.length > 0 ? details : undefined
    }
  }

  // 2. Fall back to any loaded/static Explorer tree item matching this ID or key
  for (const ext of activeExtensions) {
    if (!ext.explorerTrees) continue
    for (const tree of ext.explorerTrees) {
      const roots = loadedTrees?.[tree.id] ?? tree.items ?? tree.getItems?.()
      if (!roots || roots.length === 0) continue
      const match = findInTreeItems(roots, entityId)
      if (match) {
        return {
          id: entityId,
          label: match.item.label,
          key: match.item.key,
          breadcrumbs: match.breadcrumbs
        }
      }
    }
  }

  // 3. Always return a valid fallback so Inspector cards still render for raw keys/IDs
  return {
    id: entityId,
    label: entityId
  }
}
