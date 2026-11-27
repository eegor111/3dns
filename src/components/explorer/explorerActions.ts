import { hierarchyData, useEntityRegistry } from '../../store/entityRegistry'
import { useStore } from '../../store/useStore'
import { findNodeAndPath } from '../../utils/treeUtils'
import { useExplorerStore } from './explorerStore'

// ---------------------------------------------------------------------------
// Tree helpers (pure)
// ---------------------------------------------------------------------------

export const isDetailNode = (n: any): boolean => n.lock === 'detail' || n.chunk === 'detail'

export const getChunkStatus = (n: any): 'core' | 'detail' | 'mixed' => {
  if (n.type === 'mesh' && (!n.children || n.children.length === 0)) {
    return isDetailNode(n) ? 'detail' : 'core'
  }

  let coreCount = 0
  let detailCount = 0
  const countMeshes = (item: any) => {
    if (item.type === 'mesh') {
      if (isDetailNode(item)) detailCount++
      else coreCount++
    }
    item.children?.forEach(countMeshes)
  }
  countMeshes(n)

  if (coreCount > 0 && detailCount > 0) return 'mixed'
  if (detailCount > 0 && coreCount === 0) return 'detail'
  return 'core'
}

/** The node and all of its descendants' ids */
export const collectIds = (node: any): string[] => {
  const ids: string[] = []
  const gather = (n: any) => { ids.push(n.id); n.children?.forEach(gather) }
  gather(node)
  return ids
}

/** Ancestors from the system root down to (not including) the target, found by identity */
export const findAncestors = (target: any): any[] => {
  const trail: any[] = []
  const walk = (n: any): boolean => {
    if (n === target) return true
    if (!n.children) return false
    trail.push(n)
    for (const child of n.children) {
      if (walk(child)) return true
    }
    trail.pop()
    return false
  }
  for (const system of hierarchyData.children) {
    if (walk(system)) return trail
  }
  return []
}

export const resolveNode = (id: string | null | undefined): any | null => {
  if (!id) return null
  return findNodeAndPath(hierarchyData, id)?.node ?? null
}

/**
 * A node is effectively hidden if it or any ancestor is in hiddenSet,
 * or if it is a container whose active descendant meshes are all hidden.
 */
export const computeIsHidden = (
  node: any,
  ancestorIds: string[],
  hiddenSet: Set<string>,
  includeDetail: boolean
): boolean => {
  if (hiddenSet.size === 0) return false
  if (hiddenSet.has(node.id) || ancestorIds.some(id => hiddenSet.has(id))) return true
  if (!node.children || node.children.length === 0) return false

  let hasActiveChild = false
  const checkAllHidden = (n: any): boolean => {
    if (hiddenSet.has(n.id)) return true
    if (n.type === 'mesh' && (!n.children || n.children.length === 0)) {
      if (!includeDetail && isDetailNode(n)) return true
      hasActiveChild = true
      return false
    }
    if (!n.children || n.children.length === 0) return true
    return n.children.every(checkAllHidden)
  }
  const allChildrenHidden = checkAllHidden(node)
  return hasActiveChild && allChildrenHidden
}

// ---------------------------------------------------------------------------
// Queries (used by row rendering and command predicates)
// ---------------------------------------------------------------------------

export const isEntityHidden = (id: string | null | undefined): boolean => {
  const node = resolveNode(id)
  if (!node) return false
  const { hiddenNodeIds } = useStore.getState()
  const { includeDetail } = useEntityRegistry.getState()
  return computeIsHidden(node, findAncestors(node).map(a => a.id), new Set(hiddenNodeIds), includeDetail)
}

/** Detail-chunk nodes can't be toggled while detail chunks are unloaded (unless editing chunks) */
export const canToggleEntityVisibility = (id: string | null | undefined): boolean => {
  const node = resolveNode(id)
  if (!node) return false
  const { includeDetail, allowUnloadedToggle } = useEntityRegistry.getState()
  const isUnloaded = !includeDetail && getChunkStatus(node) === 'detail'
  return !isUnloaded || allowUnloadedToggle
}

/** True if any entity ID in the list can currently have its visibility toggled */
export const canToggleAnyVisibility = (ids: string[]): boolean =>
  ids.some(id => canToggleEntityVisibility(id))

export const entityHasChildren = (id: string | null | undefined): boolean => {
  const node = resolveNode(id)
  return Boolean(node?.children && node.children.length > 0)
}

export const entityHasBounds = (id: string | null | undefined): boolean => {
  return Boolean(resolveNode(id)?.center)
}

export const isSoloTarget = (id: string | null | undefined): boolean => {
  const node = resolveNode(id)
  return Boolean(node) && useExplorerStore.getState().soloTargetId === node.id
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/**
 * Commits a manual visibility change. Ids whose state the user changed by hand
 * are dropped from the solo record, so unsolo won't undo the user's own edits.
 */
const commitManualHidden = (before: Set<string>, next: Set<string>) => {
  const solo = useExplorerStore.getState()
  if (solo.soloTargetId && solo.canRevertSolo) {
    const changed = new Set<string>()
    before.forEach(id => { if (!next.has(id)) changed.add(id) })
    next.forEach(id => { if (!before.has(id)) changed.add(id) })
    useExplorerStore.setState({
      soloAddedIds: solo.soloAddedIds.filter(id => !changed.has(id)),
      soloRemovedIds: solo.soloRemovedIds.filter(id => !changed.has(id))
    })
  }
  useStore.getState().setHiddenNodeIds(Array.from(next))
}

export const toggleEntityVisibility = (id: string | null | undefined) => {
  const node = resolveNode(id)
  if (!node || !canToggleEntityVisibility(node.id)) return

  const { hiddenNodeIds } = useStore.getState()
  const { includeDetail } = useEntityRegistry.getState()
  const before = new Set(hiddenNodeIds)
  const ancestors = findAncestors(node)
  const isHidden = computeIsHidden(node, ancestors.map(a => a.id), before, includeDetail)
  const branchIds = collectIds(node)
  const next = new Set(before)

  if (isHidden) {
    // Unblock any hidden ancestor while keeping its other branches hidden
    ancestors.forEach((ancestor, i) => {
      if (!next.has(ancestor.id)) return
      next.delete(ancestor.id)
      const keepChildId = (ancestors[i + 1] ?? node).id
      ancestor.children?.forEach((sibling: any) => {
        if (sibling.id !== keepChildId) collectIds(sibling).forEach(sid => next.add(sid))
      })
    })
    branchIds.forEach(bid => next.delete(bid))
  } else {
    branchIds.forEach(bid => next.add(bid))
  }

  commitManualHidden(before, next)
}

/** Hide everything except this branch (and its ancestors, so the tree stays navigable) */
export const soloEntity = (id: string | null | undefined) => {
  const node = resolveNode(id)
  if (!node) return

  const keep = new Set<string>(findAncestors(node).map(a => a.id))
  collectIds(node).forEach(kid => keep.add(kid))

  const next = new Set<string>()
  hierarchyData.children.forEach((system: any) => {
    collectIds(system).forEach(sid => { if (!keep.has(sid)) next.add(sid) })
  })

  const solo = useExplorerStore.getState()
  if (solo.soloTargetId === null) {
    // First solo: remember exactly what it changes, so unsolo can revert it
    const before = new Set(useStore.getState().hiddenNodeIds)
    useExplorerStore.setState({
      soloTargetId: node.id,
      canRevertSolo: true,
      soloAddedIds: Array.from(next).filter(nid => !before.has(nid)),
      soloRemovedIds: Array.from(before).filter(bid => !next.has(bid))
    })
  } else {
    // Soloing again replaces the solo; the one chance to revert is gone
    useExplorerStore.setState({
      soloTargetId: node.id,
      canRevertSolo: false,
      soloAddedIds: [],
      soloRemovedIds: []
    })
  }

  useStore.getState().setHiddenNodeIds(Array.from(next))
}

/** Revert the first solo, or show everything if solo was replaced */
export const unsolo = () => {
  const solo = useExplorerStore.getState()
  if (!solo.soloTargetId) return

  let next: Set<string>
  if (solo.canRevertSolo) {
    next = new Set(useStore.getState().hiddenNodeIds)
    solo.soloAddedIds.forEach(id => next.delete(id))
    solo.soloRemovedIds.forEach(id => next.add(id))
  } else {
    next = new Set()
  }

  clearSolo()
  useStore.getState().setHiddenNodeIds(Array.from(next))
}

export const toggleSolo = (id: string | null | undefined) => {
  if (isSoloTarget(id)) unsolo()
  else soloEntity(id)
}

/** Forget solo state without touching visibility (e.g. after Show All / Hide All) */
export const clearSolo = () => {
  useExplorerStore.setState({
    soloTargetId: null,
    canRevertSolo: false,
    soloAddedIds: [],
    soloRemovedIds: []
  })
}

export const frameEntity = (id: string | null | undefined) => {
  const node = resolveNode(id)
  if (!node?.center) return
  useStore.getState().setTargetBounds({ center: node.center, radius: node.radius || 0.1 })
}

export const selectEntity = (id: string | null | undefined) => {
  if (!id) return
  const node = resolveNode(id)
  useStore.getState().setSelectedNodeId(node ? node.id : id)
  if (node) frameEntity(node.id)
}

const collectBranchIds = (node: any): string[] => {
  const ids: string[] = []
  const gather = (n: any) => {
    if (n.children && n.children.length > 0) {
      ids.push(n.id)
      n.children.forEach(gather)
    }
  }
  gather(node)
  return ids
}

export const toggleEntitiesVisibility = (ids: string[]) => {
  const actionable = ids.filter(id => canToggleEntityVisibility(id))
  if (actionable.length === 0) return
  const allHidden = actionable.every(id => isEntityHidden(id))
  for (const id of actionable) {
    if (isEntityHidden(id) === allHidden) {
      toggleEntityVisibility(id)
    }
  }
}

export const expandBranch = (id: string | null | undefined) => {
  const node = resolveNode(id)
  if (!node) return
  const { activeTreeId, expandTreeIds } = useExplorerStore.getState()
  const treeId = activeTreeId ?? 'anatomy'
  expandTreeIds(treeId, collectBranchIds(node))
}

export const collapseBranch = (id: string | null | undefined) => {
  const node = resolveNode(id)
  if (!node) return
  const { activeTreeId, expandedByTree, setTreeExpandedIds } = useExplorerStore.getState()
  const treeId = activeTreeId ?? 'anatomy'
  const current = expandedByTree[treeId] ?? []
  const remove = new Set(collectBranchIds(node))
  setTreeExpandedIds(treeId, current.filter(eid => !remove.has(eid)))
}
