import React from 'react'
import type { EntityBreadcrumb, EntityDetailRow, EntityMetadata, EntityNode, ExtensionTreeItem } from '@core/types'
import { findNodeAndPath, hierarchyData } from '@core/store'
import { getChunkStatus, zanatomyGroups } from './zanatomyData'
import { isZAnatomySystemVisible, useZAnatomyStore } from './zanatomyStore'
import { AnatomyChunkToggle } from './AnatomyChunkToggle'

let chunkCache = new WeakMap<object, 'core' | 'detail' | 'mixed'>()
let chunkCacheVersion = -1

function cachedChunkStatus(node: EntityNode, version: number): 'core' | 'detail' | 'mixed' {
  if (version !== chunkCacheVersion) {
    chunkCache = new WeakMap()
    chunkCacheVersion = version
  }
  let status = chunkCache.get(node)
  if (!status) {
    status = getChunkStatus(node)
    chunkCache.set(node, status)
  }
  return status
}

export function buildZAnatomyTreeItems(): ExtensionTreeItem[] {
  const { visibleSystems, chunkMode, editChunkMode, hideUnavailable, chunkVersion } = useZAnatomyStore.getState()
  const hideDetail = !editChunkMode && chunkMode === 'core' && hideUnavailable

  const mapNode = (node: EntityNode, rootSystemId: string): ExtensionTreeItem | null => {
    const chunkStatus = cachedChunkStatus(node, chunkVersion)
    if (hideDetail && chunkStatus === 'detail') return null

    const isUnloaded = chunkMode === 'core' && chunkStatus === 'detail'
    const isCoreLocked = node.lock === 'core' || (node.locked && node.chunk === 'core')
    const isDetailLocked = node.lock === 'detail' || (node.locked && node.chunk === 'detail')

    let color: string | undefined
    if (editChunkMode) {
      if (isCoreLocked) color = 'var(--text-success)'
      else if (isDetailLocked) color = 'var(--text-danger)'
    }

    const mappedChildren: ExtensionTreeItem[] | undefined = node.children?.length
      ? node.children
          .map(child => mapNode(child, rootSystemId))
          .filter((item): item is ExtensionTreeItem => item !== null)
      : undefined

    return {
      id: node.id,
      label: node.name,
      key: node.structure,
      entityIds: [node.id],
      kind: node.type === 'mesh' ? 'leaf' : 'group',
      unloaded: isUnloaded && !editChunkMode,
      hint: isUnloaded ? 'Detail chunk (not loaded in RAM while Core mode is active)' : undefined,
      color,
      trailing: editChunkMode
        ? React.createElement(AnatomyChunkToggle, { node, rootSystemId, chunkStatus })
        : undefined,
      children: mappedChildren
    }
  }

  return zanatomyGroups
    .filter(sys => isZAnatomySystemVisible(visibleSystems, sys))
    .map(sys => mapNode(sys, sys.id))
    .filter((item): item is ExtensionTreeItem => item !== null)
}

export function gatherLoadedZAnatomyIds(): string[] {
  const { visibleSystems } = useZAnatomyStore.getState()
  const allIds: string[] = []
  const gather = (n: EntityNode) => {
    allIds.push(n.id)
    n.children?.forEach(gather)
  }
  zanatomyGroups
    .filter(sys => isZAnatomySystemVisible(visibleSystems, sys))
    .forEach(gather)
  return allIds
}

export function useZAnatomyTreeRevision(): string {
  const visibleSystems = useZAnatomyStore(s => s.visibleSystems)
  const chunkMode = useZAnatomyStore(s => s.chunkMode)
  const editChunkMode = useZAnatomyStore(s => s.editChunkMode)
  const hideUnavailable = useZAnatomyStore(s => s.hideUnavailable)
  const chunkVersion = useZAnatomyStore(s => s.chunkVersion)
  return `${JSON.stringify(visibleSystems)}|${chunkMode}|${editChunkMode}|${hideUnavailable}|${chunkVersion}`
}

export function resolveZAnatomyEntity(entityId: string): EntityMetadata | null {
  const info = findNodeAndPath(hierarchyData, entityId)
  if (!info) return null
  const node = info.node as EntityNode
  const path = info.path as EntityNode[]

  const breadcrumbs: EntityBreadcrumb[] = path.slice(1).map(ancestor => ({
    id: ancestor.id,
    label: ancestor.name,
    bounds: ancestor.center ? { center: ancestor.center, radius: ancestor.radius || 0.1 } : undefined
  }))

  const details: EntityDetailRow[] = []
  if (node.type) {
    details.push({
      label: 'Type',
      value: node.type.charAt(0).toUpperCase() + node.type.slice(1),
      devOnly: true
    })
  }
  if (node.type === 'mesh') {
    if (node.poly_count !== undefined) {
      details.push({ label: 'Raw polygons', value: node.poly_count.toLocaleString(), devOnly: true })
    }
    if (node.vert_count !== undefined) {
      details.push({ label: 'Raw vertices', value: node.vert_count.toLocaleString(), devOnly: true })
    }
  }
  if (typeof node.structure === 'string') {
    details.push({ label: 'Structure key', value: node.structure, devOnly: true })
  }

  return {
    id: node.id,
    label: node.name,
    key: node.structure,
    bounds: node.center ? { center: node.center, radius: node.radius || 0.1 } : undefined,
    breadcrumbs,
    details
  }
}
