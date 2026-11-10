import { hierarchyData } from './entityRegistry'

/**
 * Linked entities: nodes that carry the same group key in the data (`structure`, written by
 * the pipeline; ADR 0003), e.g. the left and right copy of one thing. With linking on,
 * selecting or hovering one acts on all of them.
 *
 * Only nodes of the same kind link (leaf with leaf, group with group), so a leaf never
 * pulls in a whole group that happens to share its key.
 */

type AnyNode = { id: string; type?: string; structure?: string; children?: AnyNode[] }

const kindOf = (n: AnyNode) => (n.type === 'mesh' ? 'leaf' : 'group')

const idsByKey = new Map<string, string[]>()
const keyById = new Map<string, string>()

;(function index(node: AnyNode) {
  if (node.structure) {
    const k = `${kindOf(node)}:${node.structure}`
    keyById.set(node.id, k)
    const ids = idsByKey.get(k)
    if (ids) ids.push(node.id)
    else idsByKey.set(k, [node.id])
  }
  node.children?.forEach(index)
})(hierarchyData as AnyNode)

/** The entity plus every entity linked to it (just itself when it has no partners) */
export const getLinkedEntityIds = (entityId: string | null): string[] => {
  if (!entityId) return []
  const k = keyById.get(entityId)
  return (k && idsByKey.get(k)) || [entityId]
}

/** Whether two entities are linked (same group key and kind), excluding identity */
export const areLinked = (a: string | null, b: string | null): boolean => {
  if (!a || !b || a === b) return false
  const k = keyById.get(a)
  return k !== undefined && k === keyById.get(b)
}
