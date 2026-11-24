import type { EntityBreadcrumb, EntityMetadata, ExtensionManifest, ExtensionTreeItem } from '../types/engine'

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
 * 1. Active extensions that implement `resolveEntity(entityId)`.
 * 2. Loaded or static `explorerTrees` items matching `id`, `key`, or `entityIds`.
 * 3. Graceful fallback `{ id: entityId, label: entityId }` so Inspector never goes blank.
 */
export function resolveEntityMetadata(
  entityId: string | null,
  activeExtensions: ExtensionManifest[],
  loadedTrees?: Record<string, ExtensionTreeItem[]>
): EntityMetadata | null {
  if (!entityId) return null

  // 1. Dedicated metadata resolvers contributed by active extensions
  for (const ext of activeExtensions) {
    if (!ext.resolveEntity) continue
    const meta = ext.resolveEntity(entityId)
    if (meta) return meta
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
