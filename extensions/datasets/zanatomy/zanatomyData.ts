import type { EntityAssetUrls, EntityNode } from '@core/types'

/**
 * Loads Z-Anatomy modular hierarchy JSONs and GLB asset URLs from `public/data/anatomy/`
 * and `public/models/anatomy/`. Owned exclusively by the `zanatomy` dataset extension.
 */

const jsonModules = import.meta.glob<EntityNode>('../../../public/data/anatomy/*.json', {
  eager: true,
  import: 'default'
})
const glbModules = import.meta.glob<string>('../../../public/models/anatomy/*.glb', {
  query: '?url',
  eager: true,
  import: 'default'
})

export const zanatomyAssetUrls: Record<string, EntityAssetUrls> = {}

const availableGlbs = new Set(
  Object.entries(glbModules)
    .map(([filePath, url]) => {
      const match = filePath.match(/\/(?:Raw_|Optimized_)?([^/]+)_(core|detail)(?:@[^/]+)?\.glb$/i)
      if (!match) return null
      const safeName = match[1].toLowerCase()
      const chunk = match[2].toLowerCase() as 'core' | 'detail'
      const isStagingFile = /\/(Raw_|Optimized_)/i.test(filePath)
      if (!zanatomyAssetUrls[safeName]) {
        zanatomyAssetUrls[safeName] = {}
      }
      if (!zanatomyAssetUrls[safeName][chunk] || !isStagingFile) {
        zanatomyAssetUrls[safeName][chunk] = url
      }
      return chunk === 'core' ? safeName : null
    })
    .filter((name): name is string => Boolean(name))
)

export const zanatomyGroups: EntityNode[] = Object.entries(jsonModules)
  .map(([filePath, sys]) => {
    if (!sys || !sys.name || filePath.includes('palette.')) return null
    const safeName = sys.name
      .replace(/&/g, 'and')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
    if (!availableGlbs.has(safeName)) return null
    // Clone to avoid mutating Vite's frozen module object (needed by dev chunk editor)
    return JSON.parse(JSON.stringify(sys)) as EntityNode
  })
  .filter((sys): sys is EntityNode => Boolean(sys))

/** Until the user toggles systems explicitly, only the nervous system loads by default */
export const isZAnatomyGroupVisibleByDefault = (group: { id: string; name: string }): boolean =>
  group.name.toLowerCase().includes('nervous')

export const isDetailNode = (node: EntityNode): boolean =>
  node.lock === 'detail' || node.chunk === 'detail'

export const getChunkStatus = (node: EntityNode): 'core' | 'detail' | 'mixed' => {
  if (node.type === 'mesh' && (!node.children || node.children.length === 0)) {
    return isDetailNode(node) ? 'detail' : 'core'
  }

  let coreCount = 0
  let detailCount = 0
  const countMeshes = (item: EntityNode) => {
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
