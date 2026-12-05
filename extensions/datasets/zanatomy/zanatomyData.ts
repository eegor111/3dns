import type { EntityNode } from '@core/types'

/**
 * Loads Z-Anatomy modular hierarchy JSONs and GLB asset URLs from `public/data/anatomy/`
 * and `public/models/anatomy/`. Owned exclusively by the `zanatomy` dataset extension.
 */

/** Z-Anatomy's own node fields on top of Core's generic EntityNode */
export interface ZAnatomyNode extends EntityNode {
  /** Which GLB chunk the mesh ships in */
  chunk?: string
  /** Hard pin to a chunk set by chunk rules ('core' whitelist / 'detail' blacklist) */
  lock?: string
  /** Older form of `lock`: pinned to whatever `chunk` says */
  locked?: boolean
  poly_count?: number
  vert_count?: number
  children?: ZAnatomyNode[]
}

/** GLB urls of one top-level group (body system) */
export interface ZAnatomyGroupFiles {
  core?: string
  detail?: string
}

const jsonModules = import.meta.glob<ZAnatomyNode>('../../../public/data/anatomy/*.json', {
  eager: true,
  import: 'default'
})
const glbModules = import.meta.glob<string>('../../../public/models/anatomy/*.glb', {
  query: '?url',
  eager: true,
  import: 'default'
})

/** GLB file names use a slug of the system name (e.g. `Nervous system` -> `nervous_system_core.glb`) */
const toFileSlug = (name: string): string =>
  name
    .replace(/&/g, 'and')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')

const filesBySlug: Record<string, ZAnatomyGroupFiles> = {}
for (const [filePath, url] of Object.entries(glbModules)) {
  const match = filePath.match(/\/(?:Raw_|Optimized_)?([^/]+)_(core|detail)(?:@[^/]+)?\.glb$/i)
  if (!match) continue
  const slug = match[1].toLowerCase()
  const chunk = match[2].toLowerCase() as 'core' | 'detail'
  const isStagingFile = /\/(Raw_|Optimized_)/i.test(filePath)
  const entry = (filesBySlug[slug] ??= {})
  if (!entry[chunk] || !isStagingFile) entry[chunk] = url
}

/** GLB urls per top-level group id; the file-name rule stays inside this extension */
export const zanatomyGroupFiles: Record<string, ZAnatomyGroupFiles> = {}

export const zanatomyGroups: ZAnatomyNode[] = Object.entries(jsonModules)
  .map(([filePath, sys]) => {
    if (!sys || !sys.name || filePath.includes('palette.')) return null
    const files = filesBySlug[toFileSlug(sys.name)]
    if (!files?.core) return null
    zanatomyGroupFiles[sys.id] = files
    // Clone to avoid mutating Vite's frozen module object (needed by dev chunk editor)
    return JSON.parse(JSON.stringify(sys)) as ZAnatomyNode
  })
  .filter((sys): sys is ZAnatomyNode => Boolean(sys))

/** Systems that load until the user toggles them explicitly (matched against the system name) */
const DEFAULT_VISIBLE_SYSTEMS = ['visceral', 'cardiovascular', 'nervous', 'skeletal', 'joints', 'lymphoid']

export const isZAnatomyGroupVisibleByDefault = (group: { id: string; name: string }): boolean => {
  const name = group.name.toLowerCase()
  return DEFAULT_VISIBLE_SYSTEMS.some(key => name.includes(key))
}

/** The node's id and the ids of everything below it */
export const collectIds = (node: ZAnatomyNode): string[] => {
  const ids: string[] = []
  const walk = (n: ZAnatomyNode) => {
    ids.push(n.id)
    n.children?.forEach(walk)
  }
  walk(node)
  return ids
}

/** The chunk a node is pinned to by chunk rules, if any */
export const lockOf = (node: ZAnatomyNode): 'core' | 'detail' | null => {
  if (node.lock === 'core' || (node.locked && node.chunk === 'core')) return 'core'
  if (node.lock === 'detail' || (node.locked && node.chunk === 'detail')) return 'detail'
  return null
}

export const isDetailNode = (node: ZAnatomyNode): boolean =>
  node.lock === 'detail' || node.chunk === 'detail'

export const getChunkStatus = (node: ZAnatomyNode): 'core' | 'detail' | 'mixed' => {
  if (node.type === 'mesh' && (!node.children || node.children.length === 0)) {
    return isDetailNode(node) ? 'detail' : 'core'
  }

  let coreCount = 0
  let detailCount = 0
  const countMeshes = (item: ZAnatomyNode) => {
    if (item.type === 'mesh') {
      if (isDetailNode(item)) detailCount++
      else coreCount++
    }
    item.children?.forEach(countMeshes)
  }
  countMeshes(node)

  if (coreCount === 0 && detailCount === 0) return isDetailNode(node) ? 'detail' : 'core'
  if (coreCount > 0 && detailCount === 0) return 'core'
  if (detailCount > 0 && coreCount === 0) return 'detail'
  return 'mixed'
}

/** Ids of every detail-chunk mesh in the given systems (default: all) */
export const collectDetailMeshIds = (groups: ZAnatomyNode[] = zanatomyGroups): Set<string> => {
  const ids = new Set<string>()
  const walk = (n: ZAnatomyNode) => {
    if (n.type === 'mesh' && isDetailNode(n)) ids.add(n.id)
    n.children?.forEach(walk)
  }
  groups.forEach(walk)
  return ids
}
