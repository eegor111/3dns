import type { EntityBreadcrumb, EntityDetailRow, EntityMetadata, ExtensionTreeItem } from '@core/types'
import { getEntityIdsByStructure, resolveEntityKey, useEntityRegistry } from '@core/store'
import {
  formatFipatLabel,
  getTa2Roots,
  getTnaRoots,
  isFipatKey,
  lookupFipatRecord,
  resolveFipatKeyForEntity,
  useFipatStore
} from './fipatStore'
import type { Ta2Node, TnaNode } from './types'

let cachedTnaRev = ''
let cachedTnaItems: ExtensionTreeItem[] = []

let cachedTa2Rev = ''
let cachedTa2Items: ExtensionTreeItem[] = []

function buildHint(la: string, idLabel: string, tags: string[]): string {
  const parts: string[] = []
  if (la) parts.push(la)
  parts.push(idLabel)
  if (tags.length > 0) parts.push(`[${tags.join(', ')}]`)
  return parts.join(' · ')
}

function hasLinkedMesh(key: string): boolean {
  return getEntityIdsByStructure(key).length > 0
}

/** Build the TNA Explorer tree (cached per revision + entity registry revision). */
export function getTnaTreeItems(): ExtensionTreeItem[] {
  const { revision, hideCells, hideUnmatched, dimUnmatched } = useFipatStore.getState()
  const entityRev = useEntityRegistry.getState().revision
  const cacheKey = `${revision}|${entityRev}`
  if (cacheKey === cachedTnaRev) return cachedTnaItems

  const roots = getTnaRoots()
  const mapNode = (node: TnaNode): ExtensionTreeItem | null => {
    if (hideCells && node.kind === 'cell') return null

    const mappedChildren = node.children?.length
      ? node.children.map(mapNode).filter((item): item is ExtensionTreeItem => item !== null)
      : undefined

    const matched = hasLinkedMesh(node.key)
    const hasKeptChildren = Boolean(mappedChildren && mappedChildren.length > 0)
    if (hideUnmatched && !matched && !hasKeptChildren) return null

    const tags: string[] = []
    if (node.kind === 'cell') tags.push('cell')
    if (node.crossRef) tags.push('cross-ref')
    if (node.paired) tags.push('pair')
    if (node.key !== node.uid) tags.push(`→ ${node.key}`)

    const isMuted = node.kind === 'cell' || (dimUnmatched && !matched && !hasKeptChildren)

    return {
      id: node.id,
      label: formatFipatLabel(node.en),
      key: node.key,
      kind: hasKeptChildren ? 'group' : 'leaf',
      unloaded: isMuted || undefined,
      hint: buildHint(node.la, node.uid, tags),
      children: hasKeptChildren ? mappedChildren : undefined
    }
  }

  cachedTnaItems = roots.map(mapNode).filter((item): item is ExtensionTreeItem => item !== null)
  cachedTnaRev = cacheKey
  return cachedTnaItems
}

/** Build the TA2 Explorer tree (cached per revision + entity registry revision). */
export function getTa2TreeItems(): ExtensionTreeItem[] {
  const { revision, hideGeneralTerms, hideUnmatched, dimUnmatched } = useFipatStore.getState()
  const entityRev = useEntityRegistry.getState().revision
  const cacheKey = `${revision}|${entityRev}`
  if (cacheKey === cachedTa2Rev) return cachedTa2Items

  const roots = getTa2Roots()
  const mapNode = (node: Ta2Node): ExtensionTreeItem | null => {
    if (hideGeneralTerms && node.kind === 'term') return null

    const mappedChildren = node.children?.length
      ? node.children.map(mapNode).filter((item): item is ExtensionTreeItem => item !== null)
      : undefined

    const matched = hasLinkedMesh(node.key)
    const hasKeptChildren = Boolean(mappedChildren && mappedChildren.length > 0)
    if (hideUnmatched && !matched && !hasKeptChildren) return null

    const tags: string[] = []
    if (node.kind === 'term') tags.push('general term')
    if (node.inconstant) tags.push('inconstant')
    if (node.key !== node.id) tags.push(`→ ${node.key}`)

    const isMuted = node.kind === 'term' || (dimUnmatched && !matched && !hasKeptChildren)

    return {
      id: node.id,
      label: formatFipatLabel(node.en),
      key: node.key,
      kind: hasKeptChildren ? 'group' : 'leaf',
      unloaded: isMuted || undefined,
      hint: buildHint(node.la, node.id, tags),
      children: hasKeptChildren ? mappedChildren : undefined
    }
  }

  cachedTa2Items = roots.map(mapNode).filter((item): item is ExtensionTreeItem => item !== null)
  cachedTa2Rev = cacheKey
  return cachedTa2Items
}

/** Lazy loader triggered on first pick of the TNA Explorer tree. */
export async function loadTnaExplorerTree(): Promise<ExtensionTreeItem[]> {
  await useFipatStore.getState().loadTna()
  return getTnaTreeItems()
}

/** Lazy loader triggered on first pick of the TA2 Explorer tree. */
export async function loadTa2ExplorerTree(): Promise<ExtensionTreeItem[]> {
  await useFipatStore.getState().loadTa2()
  return getTa2TreeItems()
}

/** Reactive revision token for both FIPAT Explorer trees. */
export function useFipatTreeRevision(): string {
  const fipatRev = useFipatStore(s => s.revision)
  const entityRev = useEntityRegistry(s => s.revision)
  return `${fipatRev}|${entityRev}`
}

/** O(1) entity metadata resolver for Inspector headings & breadcrumbs on any FIPAT or crosswalked CURIE key. */
export function resolveFipatEntity(entityId: string): EntityMetadata | null {
  const isDirectCurie = isFipatKey(entityId) || resolveEntityKey(entityId) === entityId
  if (!isDirectCurie) return null
  const fipatKey = isFipatKey(entityId) ? entityId : resolveFipatKeyForEntity(entityId)
  if (!fipatKey) return null
  const record = lookupFipatRecord(fipatKey)
  if (!record) return null

  // Prefer the canonical source's own entry for heading & breadcrumbs
  const primary = record.baseKey.startsWith('TNA:')
    ? (record.tna ?? record.ta2)
    : (record.ta2 ?? record.tna)
  if (!primary) return null

  const baseLabel = formatFipatLabel(primary.node.en)
  const label = record.side ? `${baseLabel} (${record.side})` : baseLabel

  const breadcrumbs: EntityBreadcrumb[] = primary.breadcrumbs.map(b => ({
    id: b.key,
    label: b.label
  }))

  const details: EntityDetailRow[] = [
    { label: 'Canonical key', value: record.canonicalKey, devOnly: true }
  ]
  if (primary.node.kind !== 'structure') {
    details.push({ label: 'Kind', value: primary.node.kind, devOnly: true })
  }

  return {
    id: record.canonicalKey,
    label,
    key: record.canonicalKey,
    breadcrumbs,
    details
  }
}
