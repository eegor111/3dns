import React from 'react'
import type { EntityNode } from '@core/types'
import { AssemblyIcon } from '@core/ui'
import { zanatomyGroups } from './zanatomyData'
import { useZAnatomyStore } from './zanatomyStore'

/** Dev-only chunk editor toggle rendered in the Explorer tree row's `trailing` slot when editChunkMode is active */
export const AnatomyChunkToggle: React.FC<{
  node: EntityNode
  rootSystemId: string
  chunkStatus: 'core' | 'detail' | 'mixed'
}> = ({ node, rootSystemId, chunkStatus }) => {
  const isCoreLocked = node.lock === 'core' || (node.locked && node.chunk === 'core')
  const isDetailLocked = node.lock === 'detail' || (node.locked && node.chunk === 'detail')
  const isLocked = Boolean(isCoreLocked || isDetailLocked)

  const handleToggleCore = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (isLocked) return

    const newChunk = chunkStatus === 'core' ? 'detail' : 'core'
    const previousChunks = new Map<EntityNode, string | undefined>()
    const applyToAll = (n: EntityNode) => {
      const childCoreLocked = n.lock === 'core' || (n.locked && n.chunk === 'core')
      const childDetailLocked = n.lock === 'detail' || (n.locked && n.chunk === 'detail')
      if (n.type === 'mesh' && !childCoreLocked && !childDetailLocked) {
        previousChunks.set(n, n.chunk)
        n.chunk = newChunk
      }
      n.children?.forEach(applyToAll)
    }
    applyToAll(node)
    useZAnatomyStore.getState().bumpChunkVersion()

    const rootSystem = zanatomyGroups.find(s => s.id === rootSystemId)
    if (!rootSystem) return

    try {
      const rulesRes = await fetch('/api/chunk-rules')
      if (!rulesRes.ok) throw new Error(`HTTP ${rulesRes.status}`)
      const rules = await rulesRes.json()

      const systemName = rootSystem.name
      if (node.type === 'folder') {
        rules.blacklist_folders = rules.blacklist_folders || []
        const folderKey = node.id || node.name
        if (newChunk === 'detail') {
          if (!rules.blacklist_folders.includes(folderKey)) {
            rules.blacklist_folders.push(folderKey)
          }
        } else {
          rules.blacklist_folders = rules.blacklist_folders.filter(
            (f: string) => f !== folderKey && f !== node.name && f !== node.id
          )
        }
      } else {
        const baseKeyword = (node.name || node.id).replace(/\.(l|r)$/i, '').trim()
        if (newChunk === 'core') {
          rules.whitelist_keywords = rules.whitelist_keywords || {}
          rules.whitelist_keywords[systemName] = rules.whitelist_keywords[systemName] || []
          if (!rules.whitelist_keywords[systemName].includes(baseKeyword)) {
            rules.whitelist_keywords[systemName].push(baseKeyword)
          }
          if (rules.blacklist_patterns) {
            rules.blacklist_patterns = rules.blacklist_patterns.filter((p: string) => !p.includes(baseKeyword))
          }
        } else {
          if (rules.whitelist_keywords?.[systemName]) {
            rules.whitelist_keywords[systemName] = rules.whitelist_keywords[systemName].filter(
              (k: string) => k.toLowerCase() !== baseKeyword.toLowerCase()
            )
          }
          const sysDefault = rules.system_defaults?.[systemName] || 'core'
          if (sysDefault === 'core') {
            rules.blacklist_patterns = rules.blacklist_patterns || []
            const escaped = baseKeyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
            const pattern = `^${escaped}(\\.[lr])?$`
            if (!rules.blacklist_patterns.includes(pattern)) {
              rules.blacklist_patterns.push(pattern)
            }
          }
        }
      }

      const saveRes = await fetch('/api/save-chunk-rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rules })
      })
      if (!saveRes.ok) throw new Error(`HTTP ${saveRes.status}`)
    } catch (err) {
      previousChunks.forEach((chunk, meshNode) => { meshNode.chunk = chunk })
      useZAnatomyStore.getState().bumpChunkVersion()
      console.error('Failed to save chunk modification to chunk_rules.json; reverted in memory:', err)
    }
  }

  return (
    <div
      onClick={handleToggleCore}
      onDoubleClick={(e) => e.stopPropagation()}
      style={{
        padding: '0 4px',
        cursor: isLocked ? 'not-allowed' : 'pointer',
        opacity: isLocked ? 0.35 : 0.9
      }}
      title={
        isCoreLocked
          ? 'Locked to CORE (Protected by Whitelist)'
          : isDetailLocked
            ? 'Locked to DETAIL (Hard Barrier / Blacklist)'
            : `Chunk: ${chunkStatus.toUpperCase()} (Click to toggle)`
      }
    >
      <AssemblyIcon
        size={14}
        color={
          chunkStatus === 'core'
            ? 'var(--accent-success)'
            : chunkStatus === 'detail'
              ? 'var(--accent-danger)'
              : 'var(--text-interactive)'
        }
      />
    </div>
  )
}
