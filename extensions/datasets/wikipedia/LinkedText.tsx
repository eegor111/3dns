import React from 'react'
import {
  findNodeAndPath,
  getEntityIdsByStructure,
  hierarchyData,
  hoverEntity,
  useStore
} from '@core/store'
import type { WikipediaMention } from './wikipediaStore'

/**
 * Hoverable structure names inside Wikipedia text (same behaviour as the OpenStax reader).
 * Hover lights the structure in 3D; click selects and frames it, or selects its FIPAT key when no
 * mesh exists. Mentions are unchecked automatic matches (bundles/wikipedia/scripts/link_terms.py).
 */

const FIPAT_KEY_RE = /^(TNA|TA2):\d+(?:\.[lr])?$/

function hoverKey(key: string | null): void {
  if (!key) return hoverEntity(null)
  const entityId = getEntityIdsByStructure(key)[0]
  if (entityId) hoverEntity(entityId)
}

function selectKey(key: string): void {
  const { setSelectedNodeId, setTargetBounds } = useStore.getState()
  const entityId = getEntityIdsByStructure(key)[0]
  if (!entityId) {
    if (FIPAT_KEY_RE.test(key)) setSelectedNodeId(key)
    return
  }
  setSelectedNodeId(entityId)
  const node = findNodeAndPath(hierarchyData, entityId)?.node
  if (node?.center) setTargetBounds({ center: node.center, radius: node.radius || 0.1 })
}

/**
 * Render `text` (a slice of a longer field starting at `offset`) with its structure mentions as
 * hoverable spans. `mentions` use offsets into the full field and must be sorted by start.
 */
export const LinkedText: React.FC<{ text: string; offset: number; mentions?: WikipediaMention[] }> = ({
  text,
  offset,
  mentions
}) => {
  if (!mentions || mentions.length === 0) return <>{text}</>
  const parts: React.ReactNode[] = []
  let cursor = 0
  for (const m of mentions) {
    if (!m.key) continue
    const start = m.start - offset
    const end = m.end - offset
    if (start < cursor || end > text.length) continue
    const key = m.key
    const hasMesh = getEntityIdsByStructure(key).length > 0
    if (start > cursor) parts.push(text.slice(cursor, start))
    parts.push(
      <span
        key={`${m.start}-${m.end}`}
        role="button"
        tabIndex={0}
        title={hasMesh ? 'Hover to light in 3D, click to select' : 'Click to inspect in FIPAT'}
        onMouseEnter={() => hoverKey(key)}
        onMouseLeave={() => hoverKey(null)}
        onFocus={() => hoverKey(key)}
        onBlur={() => hoverKey(null)}
        onClick={e => {
          e.stopPropagation()
          hoverKey(null)
          selectKey(key)
        }}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            e.stopPropagation()
            hoverKey(null)
            selectKey(key)
          }
        }}
        style={{
          color: 'var(--text-interactive)',
          cursor: 'pointer',
          textDecoration: 'underline',
          textDecorationStyle: 'dotted',
          textUnderlineOffset: '2px'
        }}
      >
        {text.slice(start, end)}
      </span>
    )
    cursor = end
  }
  if (parts.length === 0) return <>{text}</>
  if (cursor < text.length) parts.push(text.slice(cursor))
  return <>{parts}</>
}
