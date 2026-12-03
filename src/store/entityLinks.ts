/**
 * Linked entities: nodes that carry the same group key in the data (`structure`, ADR 0003),
 * e.g. the left and right copy of one thing. With linking on, selecting or hovering one
 * acts on all of them.
 *
 * Domain-blind: starts empty and re-indexes whenever an entity source registers or unregisters
 * in `entityRegistry.ts`.
 */

import { getBaseId, getEquivalentIds, getSideOfId } from './crosswalkRegistry'

type StructureSide = 'left' | 'right'
type AnyNode = { id: string; type?: string; structure?: string; side?: StructureSide; children?: AnyNode[] }

const kindOf = (n: AnyNode) => (n.type === 'mesh' ? 'leaf' : 'group')

const idsByKey = new Map<string, string[]>()
const keyById = new Map<string, string>()
const idsByStructure = new Map<string, { all: string[]; left: string[]; right: string[] }>()

/** Rebuild all entity link indexes from the current registered hierarchy root */
export function rebuildEntityLinks(root: AnyNode): void {
  idsByKey.clear()
  keyById.clear()
  idsByStructure.clear()

  const index = (node: AnyNode) => {
    if (node.structure) {
      const k = `${kindOf(node)}:${node.structure}`
      keyById.set(node.id, k)
      const ids = idsByKey.get(k)
      if (ids) ids.push(node.id)
      else idsByKey.set(k, [node.id])

      let bucket = idsByStructure.get(node.structure)
      if (!bucket) {
        bucket = { all: [], left: [], right: [] }
        idsByStructure.set(node.structure, bucket)
      }
      bucket.all.push(node.id)
      if (node.side === 'left') bucket.left.push(node.id)
      else if (node.side === 'right') bucket.right.push(node.id)
    }
    node.children?.forEach(index)
  }

  index(root)
}

function lookupDirectStructure(structureKey: string, side?: StructureSide): string[] {
  let lookupKey = structureKey
  let effectiveSide = side
  if (!effectiveSide && structureKey.endsWith('.l')) {
    lookupKey = structureKey.slice(0, -2)
    effectiveSide = 'left'
  } else if (!effectiveSide && structureKey.endsWith('.r')) {
    lookupKey = structureKey.slice(0, -2)
    effectiveSide = 'right'
  }
  const bucket = idsByStructure.get(lookupKey)
  if (!bucket) return []
  if (effectiveSide === 'left') return bucket.left
  if (effectiveSide === 'right') return bucket.right
  return bucket.all
}

/**
 * All entity IDs carrying a structure key (or an exact crosswalk equivalent),
 * optionally filtered by side. Accepts `.l` (left) or `.r` (right) keys as well as
 * native keys in other ID schemes (e.g. `FMA:`, `UBERON:`, `wikidata:`).
 */
export const getEntityIdsByStructure = (structureKey: string, side?: StructureSide): string[] => {
  if (!structureKey) return []
  const direct = lookupDirectStructure(structureKey, side)
  if (direct.length > 0) return direct

  for (const eqId of getEquivalentIds(structureKey)) {
    if (eqId === structureKey) continue
    const hits = lookupDirectStructure(eqId, side)
    if (hits.length > 0) return hits
  }

  const baseId = getBaseId(structureKey)
  const inferredSide = side ?? getSideOfId(structureKey) ?? undefined
  if (baseId && inferredSide) {
    for (const eqId of getEquivalentIds(baseId)) {
      const hits = lookupDirectStructure(eqId, inferredSide)
      if (hits.length > 0) return hits
    }
  }

  return []
}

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
