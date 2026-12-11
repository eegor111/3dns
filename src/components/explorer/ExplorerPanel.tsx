import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback, useContext, createContext } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, FileText, Settings } from 'lucide-react'
import { IconButton } from '../controls'
import { useStore, hoverEntity } from '../../store/useStore'
import { useEntityRegistry, getEntityAvailability } from '../../store/entityRegistry'
import { areLinked, getEntityIdsByStructure } from '../../store/entityLinks'
import { useLayoutStore } from '../../store/layoutStore'
import { useActiveExtensions } from '../../store/extensionStore'
import type { ExtensionTree, ExtensionTreeItem } from '../../types/engine'
import { AssemblyIcon } from '../icons/AssemblyIcon'
import { CornersIcon, DotIcon, LinesIcon } from '../icons/EntryStateIcons'
import { RegionIcon } from '../icons/RegionIcon'
import { ViewIcon, ViewOffIcon } from '../icons/ViewIcon'
import {
  toggleEntitiesVisibility,
  canToggleAnyVisibility,
  isEntityHidden,
  toggleSolo,
  selectEntity,
  clearSolo
} from './explorerActions'
import { useExplorerStore } from './explorerStore'
import '../controls/controls.css'

const HiddenSetContext = createContext<Set<string>>(new Set())
const EmptyIds: string[] = []
const EmptySet: ReadonlySet<string> = new Set()
const EmptyItems: ExtensionTreeItem[] = []
const useNoopRevision = () => 0

// --- Virtual list constants --------------------------------------------------
const ROW_H = 26
const INDENT = 12
const PAD_TOP = 2
const PAD_BOTTOM = 4
const OVERSCAN = 10

interface FlatRow {
  item: ExtensionTreeItem
  level: number
  /** Ancestor item ids, root first */
  path: string[]
  index: number
  /** Index after this row's last open descendant */
  end: number
  parent: number
  isOpenFolder: boolean
}

/** Resolve all entity IDs an item maps to directly (explicit entityIds or structure key lookup) */
function resolveItemEntityIds(item: ExtensionTreeItem): string[] {
  if (item.entityIds && item.entityIds.length > 0) return item.entityIds
  if (item.key) return getEntityIdsByStructure(item.key)
  return EmptyIds
}

/** Collect all entity IDs owned by an item or any of its descendants (for folder visibility toggling) */
function collectSubtreeEntityIds(item: ExtensionTreeItem, resolvedChildren?: ExtensionTreeItem[]): string[] {
  const direct = resolveItemEntityIds(item)
  if (direct.length > 0) return direct
  const kids = resolvedChildren ?? item.children
  if (!kids || kids.length === 0) return EmptyIds
  const found = new Set<string>()
  const walk = (nodes: ExtensionTreeItem[]) => {
    for (const n of nodes) {
      for (const id of resolveItemEntityIds(n)) found.add(id)
      if (n.children && n.children.length > 0) walk(n.children)
    }
  }
  walk(kids)
  return found.size > 0 ? Array.from(found) : EmptyIds
}

/**
 * What backs a row: a mesh that is drawn, switched off, or unavailable (can't be turned on now),
 * nothing (a real structure without a model), or text by nature (a term, a cell type).
 */
type EntryState = 'drawn' | 'off' | 'unavailable' | 'none' | 'text'

function getEntryState(item: ExtensionTreeItem, entityIds: string[]): EntryState {
  if (item.textOnly) return 'text'
  if (entityIds.length === 0) return 'none'
  let off = false
  let known = false
  for (const id of entityIds) {
    const availability = getEntityAvailability(id)
    if (availability === 'drawn') return 'drawn'
    if (availability === 'off') off = true
    if (availability) known = true
  }
  // Ids no source knows (e.g. another viewer's) keep the plain mesh look
  if (!known) return 'drawn'
  return off ? 'off' : 'unavailable'
}

/**
 * Icon for a row without children. `accent` wins (selected); otherwise the state picks shape and colour.
 * Returns null when the row has nothing to show (not an anatomy entry).
 */
function entryIcon(item: ExtensionTreeItem, state: EntryState, accent: string | null, isHidden: boolean): React.ReactNode {
  const gray = 'var(--text-secondary)'
  if (state === 'text') return <LinesIcon size={14} color={accent ?? gray} />
  if (state === 'unavailable') return <CornersIcon size={14} color={accent ?? gray} />
  if (state === 'drawn') return <AssemblyIcon size={14} color={accent ?? (isHidden ? gray : 'var(--tree-icon-leaf)')} />
  if (state === 'off') return <AssemblyIcon size={14} color={accent ?? gray} />
  if (item.open) return null
  if (item.kind === 'leaf') return <DotIcon size={14} color={accent ?? gray} />
  return null
}

interface HoverTarget {
  /** Id the hover is announced under: the row's own entity, else its key, else its row id */
  anchor: string
  /** Every entity the row stands for: its own plus everything below it */
  ids: string[]
}

/** Cached per item object; trees rebuild their items when the data behind them changes */
const hoverTargetCache = new WeakMap<ExtensionTreeItem, HoverTarget | null>()

/**
 * What hovering a row should light up. A folder lights everything under it, even when it has
 * no mesh of its own or its own mesh sits elsewhere in the 3D hierarchy than its tree children.
 */
function getHoverTarget(item: ExtensionTreeItem, resolvedChildren?: ExtensionTreeItem[]): HoverTarget | null {
  const cached = hoverTargetCache.get(item)
  if (cached !== undefined) return cached

  const own = resolveItemEntityIds(item)
  const found = new Set<string>(own)
  if (item.subtreeEntityIds) {
    for (const id of item.subtreeEntityIds()) found.add(id)
  } else {
    const walk = (nodes: ExtensionTreeItem[]) => {
      for (const n of nodes) {
        for (const id of resolveItemEntityIds(n)) found.add(id)
        if (n.children && n.children.length > 0) walk(n.children)
      }
    }
    walk(resolvedChildren ?? item.children ?? EmptyItems)
  }

  const target = found.size > 0
    ? { anchor: own[0] ?? item.key ?? item.id, ids: Array.from(found) }
    : null
  // Lazily loaded children may still arrive; only cache once nothing is pending
  if (item.subtreeEntityIds || !item.loadChildren || resolvedChildren) hoverTargetCache.set(item, target)
  return target
}

/** Find the chain of items from root to the first item matching `targetId` (by id, key, or entityIds) */
function findItemChain(
  roots: ExtensionTreeItem[],
  targetId: string,
  getChildren: (item: ExtensionTreeItem) => ExtensionTreeItem[] | undefined
): ExtensionTreeItem[] | null {
  const walk = (items: ExtensionTreeItem[], trail: ExtensionTreeItem[]): ExtensionTreeItem[] | null => {
    for (const item of items) {
      const nextTrail = [...trail, item]
      const ids = resolveItemEntityIds(item)
      if (item.id === targetId || item.key === targetId || ids.includes(targetId)) {
        return nextTrail
      }
      const children = getChildren(item)
      if (children && children.length > 0) {
        const found = walk(children, nextTrail)
        if (found) return found
      }
    }
    return null
  }
  return walk(roots, [])
}

/**
 * Flatten the open part of the tree into rows. `peek` holds item ids that must stay visible even
 * inside closed folders (the selection path): a closed folder then shows only its peeked child.
 */
const flattenTree = (
  roots: ExtensionTreeItem[],
  expanded: Set<string>,
  getChildren: (item: ExtensionTreeItem) => ExtensionTreeItem[] | undefined,
  peek: ReadonlySet<string> = EmptySet
): FlatRow[] => {
  const rows: FlatRow[] = []
  const walk = (item: ExtensionTreeItem, level: number, path: string[], parent: number) => {
    const index = rows.length
    const children = getChildren(item)
    const shown = !children || children.length === 0
      ? EmptyItems
      : expanded.has(item.id)
        ? children
        : peek.size > 0 && peek.has(item.id) ? children.filter(c => peek.has(c.id)) : EmptyItems
    const isOpenFolder = shown.length > 0
    const row: FlatRow = { item, level, path, index, end: index + 1, parent, isOpenFolder }
    rows.push(row)
    if (isOpenFolder) {
      const childPath = [...path, item.id]
      for (const child of shown) walk(child, level + 1, childPath, index)
      row.end = rows.length
    }
  }
  roots.forEach(r => walk(r, 0, EmptyIds, -1))
  return rows
}

const rowTop = (index: number) => PAD_TOP + index * ROW_H

const stuckFolders = (rows: FlatRow[], scrollTop: number): { row: FlatRow; y: number }[] => {
  const stuck: { row: FlatRow; y: number }[] = []
  for (let level = 0; ; level++) {
    const line = scrollTop + level * ROW_H
    const at = Math.floor((line - PAD_TOP) / ROW_H)
    if (at < 0 || at >= rows.length) break
    let r: FlatRow | undefined = rows[at]
    while (r && r.level > level) r = r.parent >= 0 ? rows[r.parent] : undefined
    if (!r || r.level !== level || !r.isOpenFolder) break
    const y = Math.max(rowTop(r.index), Math.min(line, rowTop(r.end) - ROW_H))
    if (y > rowTop(r.index)) stuck.push({ row: r, y })
  }
  return stuck
}

/** One Set per array instance (store arrays are replaced, never mutated), so lookups are O(1) */
const setCache = new WeakMap<readonly string[], Set<string>>()
const asSet = (ids: readonly string[]): Set<string> => {
  let s = setCache.get(ids)
  if (!s) {
    s = new Set(ids)
    setCache.set(ids, s)
  }
  return s
}

/**
 * Laser flyout: extends a truncated row's full label outwards over the canvas.
 */
const LaserFlyout = ({ pos, color, background, icon, name, isItalic }: {
  pos: { top: number; left: number; height: number }
  color: string
  background: string
  icon: React.ReactNode
  name: string
  isItalic: boolean
}) => createPortal(
  <div
    style={{
      position: 'fixed',
      top: `${pos.top}px`,
      left: `${pos.left}px`,
      height: `${pos.height}px`,
      display: 'flex',
      alignItems: 'center',
      gap: '4px',
      padding: '0 8px 0 4px',
      backgroundColor: background,
      backgroundImage: 'linear-gradient(var(--bg-hover), var(--bg-hover))',
      color,
      borderRadius: '3px',
      zIndex: 99999,
      pointerEvents: 'none',
      whiteSpace: 'nowrap',
      width: 'max-content',
      fontSize: '13px'
    }}
  >
    <div style={{ width: 14, height: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      {icon}
    </div>
    <span style={{ fontStyle: isItalic ? 'italic' : 'normal', paddingRight: '6px' }}>
      {name}
    </span>
  </div>,
  document.body
)

/**
 * Unified row renderer for ALL Explorer trees.
 * Capabilities adapt purely from item fields:
 * - `entityIds` / `key`: hover highlight, selection, visibility eye, solo, right-click commands
 * - `open`: opens a target panel/reader ref (e.g. OpenStax section)
 * - `children` / `hasChildren`: expandable folder with sticky header & indent guide
 * - `unloaded`, `hint`, `color`, `trailing`: optional per-item metadata/actions
 */
const UnifiedTreeRow = React.memo(({
  treeId,
  item,
  resolvedChildren,
  level,
  top,
  stuck = false
}: {
  treeId: string
  item: ExtensionTreeItem
  resolvedChildren?: ExtensionTreeItem[]
  level: number
  top: number
  stuck?: boolean
}) => {
  const entityIds = useMemo(() => resolveItemEntityIds(item), [item])
  const visibilityEntityIds = useMemo(
    () => collectSubtreeEntityIds(item, resolvedChildren),
    [item, resolvedChildren]
  )
  const primaryEntityId = entityIds[0] ?? null
  const hoverAnchor = primaryEntityId ?? item.key ?? item.id
  const hasEntity = entityIds.length > 0
  const hasVisibilityTargets = visibilityEntityIds.length > 0

  const isSelected = useStore(state =>
    primaryEntityId !== null &&
    (state.selectedNodeId === primaryEntityId ||
      entityIds.includes(state.selectedNodeId ?? '') ||
      (state.linkEntities && areLinked(state.selectedNodeId, primaryEntityId)))
  )
  const isSelectedAncestor = useStore(state =>
    primaryEntityId !== null && state.selectedNodePath.includes(primaryEntityId)
  )
  const isGlobalHovered = useStore(state =>
    state.hoveredNodeId === hoverAnchor ||
    (primaryEntityId !== null &&
      (entityIds.includes(state.hoveredNodeId ?? '') ||
        (state.linkEntities && areLinked(state.hoveredNodeId, primaryEntityId))))
  )
  const isTrailHovered = useExplorerStore(state => asSet(state.hoverTrailIds).has(item.id))

  const inactiveRevision = useEntityRegistry(state => state.inactiveRevision)
  const registryRevision = useEntityRegistry(state => state.revision)
  const entryState = useMemo(() => {
    void inactiveRevision
    void registryRevision
    return getEntryState(item, entityIds)
  }, [item, entityIds, inactiveRevision, registryRevision])
  const hiddenSet = useContext(HiddenSetContext)
  const isHidden = useMemo(() => {
    void hiddenSet
    void inactiveRevision
    return hasVisibilityTargets && visibilityEntityIds.every(eid => isEntityHidden(eid))
  }, [hasVisibilityTargets, visibilityEntityIds, hiddenSet, inactiveRevision])

  const openTarget = item.open
  const currentPanelRef = useLayoutStore(state => (openTarget ? state.panelRefs[openTarget.panel]?.ref : undefined))
  const isOpenTarget = Boolean(
    openTarget &&
    currentPanelRef &&
    (currentPanelRef === openTarget.ref ||
      currentPanelRef.startsWith(`${openTarget.ref}#`) ||
      currentPanelRef.startsWith(`${openTarget.ref}?`))
  )

  const isExpanded = useExplorerStore(state => asSet(state.expandedByTree[treeId] ?? EmptyIds).has(item.id))
  const isLoadingChildren = useExplorerStore(state => Boolean(state.loadingChildren[`${treeId}:${item.id}`]))
  const hasChildren = Boolean(item.hasChildren || (resolvedChildren && resolvedChildren.length > 0))
  const isUnloaded = Boolean(item.unloaded) || (!hasChildren && entryState === 'unavailable')

  const textRef = useRef<HTMLSpanElement>(null)
  const [isRowHovered, setIsRowHovered] = useState(false)
  /** Whether this row announced the current hover (so leaving only clears its own) */
  const didHoverRef = useRef(false)
  const isHovered = isRowHovered || isGlobalHovered
  const [laserPos, setLaserPos] = useState<{ top: number; left: number; height: number } | null>(null)

  const toggleExpand = () => {
    useExplorerStore.getState().toggleTreeNodeExpansion(treeId, item.id)
    if (!isExpanded && item.loadChildren && !resolvedChildren) {
      useExplorerStore.getState().loadItemChildren(treeId, item)
    }
  }

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (openTarget) {
      useLayoutStore.getState().openPanel(openTarget.panel, openTarget.ref)
      if (hasChildren && !isExpanded) toggleExpand()
      return
    }
    if (hasChildren) {
      if (e.detail > 1) return
      toggleExpand()
      return
    }
    if (primaryEntityId) {
      selectEntity(primaryEntityId)
    } else if (item.key) {
      selectEntity(item.key)
    }
  }

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (openTarget) return
    if (primaryEntityId) {
      selectEntity(primaryEntityId)
    } else if (item.key) {
      selectEntity(item.key)
    }
  }

  const stopDoubleClick = (e: React.MouseEvent) => e.stopPropagation()

  const handleToggleVis = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!hasVisibilityTargets || !canToggleAnyVisibility(visibilityEntityIds)) return
    const willHide = !isHidden && !isUnloaded
    toggleEntitiesVisibility(visibilityEntityIds)
    if (willHide && hasChildren && isExpanded) {
      useExplorerStore.getState().toggleTreeNodeExpansion(treeId, item.id)
    }
  }

  const handleSoloVis = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (primaryEntityId) toggleSolo(primaryEntityId)
  }

  const handleOpenMenu = (e: React.MouseEvent) => {
    if (!primaryEntityId) return
    e.preventDefault()
    e.stopPropagation()
    useLayoutStore.getState().openEntityContextMenu(e.clientX, e.clientY, primaryEntityId)
  }

  const getRowColor = () => {
    if (isSelected) return 'var(--accent-selection)'
    // Same colour as mesh links in the Inspector: "this name has a 3D mesh, lit right now"
    if (isHovered && hasVisibilityTargets) return 'var(--text-entity-link)'
    if (isHidden) return 'var(--text-secondary)'
    if (isUnloaded) return 'var(--text-secondary)'
    if (item.color) return item.color
    if (isOpenTarget) return 'var(--text-interactive)'
    return 'var(--text-primary)'
  }

  const restingIcon = hasChildren ? (
    <RegionIcon
      size={14}
      isExpanded={isExpanded}
      color={
        isSelected || isSelectedAncestor || isOpenTarget
          ? (isOpenTarget && !isSelected ? 'var(--text-interactive)' : 'var(--accent-selection)')
          : (isHidden || isUnloaded ? 'var(--text-secondary)' : (isExpanded ? 'var(--tree-icon-open)' : 'var(--tree-icon)'))
      }
    />
  ) : (
    entryIcon(item, entryState, isSelected || isSelectedAncestor ? 'var(--accent-selection)' : null, isHidden) ?? (
      openTarget ? (
        <FileText size={13} color={isOpenTarget ? 'var(--text-interactive)' : 'var(--text-secondary)'} />
      ) : (
        <span style={{ width: 14 }} />
      )
    )
  )

  const eyeIcon = isHidden ? (
    <ViewOffIcon size={14} color="var(--text-secondary)" />
  ) : (
    <ViewIcon size={14} color={isSelected || isSelectedAncestor ? 'var(--accent-selection)' : (isUnloaded ? 'var(--text-secondary)' : 'var(--text-primary)')} />
  )

  const isOpenFolder = hasChildren && isExpanded

  return (
    <>
      <div
        data-node-id={item.id}
        className="tree-node-row"
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
        onContextMenu={hasEntity ? handleOpenMenu : undefined}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '4px',
          padding: '0 4px 0 0',
          height: `${ROW_H}px`,
          cursor: 'pointer',
          position: 'absolute',
          top: `${top}px`,
          left: `${level * INDENT}px`,
          right: 0,
          zIndex: stuck ? 20 - level : (isOpenFolder ? 2 : 1),
          backgroundColor: isOpenFolder ? 'var(--bg-secondary)' : 'transparent',
          backgroundImage: (isSelected || isHovered || isTrailHovered || isOpenTarget) ? 'linear-gradient(var(--bg-hover), var(--bg-hover))' : 'none',
          color: getRowColor(),
          borderRadius: '3px',
          userSelect: 'none',
          fontSize: '13px',
          boxShadow: isOpenFolder ? '0 1px 2px var(--ui-shadow)' : 'none',
          opacity: isUnloaded ? 0.35 : 1
        }}
        onMouseEnter={(e) => {
          setIsRowHovered(true)
          const target = getHoverTarget(item, resolvedChildren)
          if (target) {
            hoverEntity(target.anchor, target.ids)
            didHoverRef.current = true
          }
          if (!item.trailing && textRef.current && textRef.current.scrollWidth > textRef.current.clientWidth + 1) {
            const rect = e.currentTarget.getBoundingClientRect()
            setLaserPos({ top: rect.top, left: rect.left, height: rect.height })
          }
        }}
        onMouseLeave={() => {
          setIsRowHovered(false)
          if (didHoverRef.current) {
            hoverEntity(null)
            didHoverRef.current = false
          }
          setLaserPos(null)
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', overflow: 'hidden', flex: 1, height: '100%' }}>
          {hasVisibilityTargets ? (
            <div
              className="vis-toggle-btn"
              onClick={handleToggleVis}
              onDoubleClick={stopDoubleClick}
              onContextMenu={primaryEntityId ? handleSoloVis : undefined}
              style={{
                width: 22,
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                cursor: 'pointer'
              }}
              title={
                item.hint
                  ? item.hint
                  : isHidden
                    ? 'Hidden (Click to Show, Right-click to Solo)'
                    : isHovered
                      ? 'Click to Hide, Right-click to Solo'
                      : item.label
              }
            >
              {isHovered ? eyeIcon : restingIcon}
            </div>
          ) : (
            <div
              onClick={(e) => {
                if (!hasChildren) return
                e.stopPropagation()
                toggleExpand()
              }}
              style={{
                width: 22,
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                cursor: hasChildren || openTarget ? 'pointer' : 'default'
              }}
            >
              {restingIcon}
            </div>
          )}

          <span
            ref={textRef}
            title={item.hint}
            style={{
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              fontStyle: item.kind === 'leaf' ? 'italic' : 'normal',
              fontWeight: isOpenTarget ? 500 : undefined,
              color: getRowColor()
            }}
          >
            {item.label}
          </span>
          {isLoadingChildren && (
            <span style={{ fontSize: '11px', color: 'var(--text-secondary)', marginLeft: '6px', flexShrink: 0 }}>
              …
            </span>
          )}
        </div>

        {item.trailing && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
            {item.trailing}
          </div>
        )}
      </div>

      {laserPos && !item.trailing && (
        <LaserFlyout
          pos={laserPos}
          color={getRowColor()}
          background={isOpenFolder ? 'var(--bg-secondary)' : 'var(--bg-module)'}
          name={item.label}
          isItalic={item.kind === 'leaf'}
          icon={restingIcon}
        />
      )}
    </>
  )
})

/**
 * Indent guide for an open folder: clickable gutter to collapse + hover tint.
 */
const GuideSegment = React.memo(({
  label,
  hover,
  top,
  height,
  left,
  onCollapse
}: {
  label: string
  hover: HoverTarget | null
  top: number
  height: number
  left: number
  onCollapse: () => void
}) => {
  const hoverId = hover?.anchor ?? null
  const isGlobalHovered = useStore(state =>
    hoverId !== null &&
    (state.hoveredNodeId === hoverId || (state.linkEntities && areLinked(state.hoveredNodeId, hoverId)))
  )
  return (
    <div
      className="tree-children-container"
      style={{
        position: 'absolute',
        top: `${top}px`,
        height: `${height}px`,
        left: `${left}px`,
        right: 0,
        pointerEvents: 'none',
        backgroundColor: isGlobalHovered ? 'color-mix(in srgb, var(--tree-guide-hover) 4%, transparent)' : undefined
      }}
    >
      <div
        className="tree-guide-line"
        style={{ pointerEvents: 'auto' }}
        onClick={(e) => {
          e.stopPropagation()
          onCollapse()
        }}
        onMouseEnter={() => { if (hover) hoverEntity(hover.anchor, hover.ids) }}
        onMouseLeave={() => { if (hover) hoverEntity(null) }}
        title={`Click to collapse ${label}`}
      >
        <div
          className="tree-guide-bar"
          style={{
            backgroundColor: isGlobalHovered ? 'var(--tree-guide-hover)' : undefined,
            width: isGlobalHovered ? '2px' : undefined
          }}
        />
      </div>
    </div>
  )
})

type PeekRow = { item: ExtensionTreeItem; level: number }
type PeekStackData = { side: 'top' | 'bottom'; rows: PeekRow[] }
interface Peek {
  /** Folder rows on the path that are open on screen while the item itself is inside a closed one */
  trailIds: string[]
  /** Path pinned to the top/bottom edge when the item's row is scrolled out of view */
  stack: PeekStackData | null
  /** Floating rows under an on-screen closed folder: the path inside it */
  float: { top: number; rows: PeekRow[] } | null
}
const NoPeek: Peek = { trailIds: EmptyIds, stack: null, float: null }

/**
 * Display-only row used by the peek stacks (hovered item from 3D/Inspector, or the selection).
 * The last row (the hovered item) uses the entity-link colour. Selection colours win, same as tree
 * rows: selected item cyan, folders on the selection path keep cyan icons.
 */
const HoverStackRow = ({
  treeId,
  item,
  level,
  isAnchor,
  stackKey
}: {
  treeId: string
  item: ExtensionTreeItem
  level: number
  isAnchor: boolean
  stackKey: string
}) => {
  const isExpanded = useExplorerStore(state => asSet(state.expandedByTree[treeId] ?? EmptyIds).has(item.id))
  const hasChildren = Boolean(item.hasChildren || (item.children && item.children.length > 0))
  const isLeaf = item.kind === 'leaf'
  const entityIds = useMemo(() => resolveItemEntityIds(item), [item])
  const entryState = getEntryState(item, entityIds)
  const primaryEntityId = entityIds[0] ?? null
  const isSelected = useStore(state =>
    primaryEntityId !== null &&
    (state.selectedNodeId === primaryEntityId ||
      entityIds.includes(state.selectedNodeId ?? '') ||
      (state.linkEntities && areLinked(state.selectedNodeId, primaryEntityId)))
  )
  const isSelectedAncestor = useStore(state =>
    primaryEntityId !== null && state.selectedNodePath.includes(primaryEntityId)
  )
  const iconColor = isSelected || isSelectedAncestor ? 'var(--accent-selection)' : null
  const textColor = isSelected ? 'var(--accent-selection)' : isAnchor ? 'var(--text-entity-link)' : 'var(--text-primary)'

  const rowRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLSpanElement>(null)
  const [laserPos, setLaserPos] = useState<{ top: number; left: number; height: number } | null>(null)
  useLayoutEffect(() => {
    let next: { top: number; left: number; height: number } | null = null
    if (isAnchor && rowRef.current && textRef.current && textRef.current.scrollWidth > textRef.current.clientWidth + 1) {
      const rect = rowRef.current.getBoundingClientRect()
      next = { top: rect.top, left: rect.left + level * INDENT, height: rect.height }
    }
    setLaserPos(next)
  }, [isAnchor, level, stackKey])

  const icon = hasChildren ? (
    <RegionIcon size={14} isExpanded={isExpanded} color={iconColor ?? (isExpanded ? 'var(--tree-icon-open)' : 'var(--tree-icon)')} />
  ) : entryIcon(item, entryState, iconColor, false)

  return (
    <>
      <div
        ref={rowRef}
        style={{
          display: 'flex',
          alignItems: 'center',
          height: `${ROW_H}px`,
          paddingLeft: `${level * INDENT}px`,
          paddingRight: '4px',
          backgroundColor: 'var(--bg-secondary)',
          backgroundImage: isAnchor ? 'linear-gradient(var(--bg-hover), var(--bg-hover))' : 'none',
          boxShadow: '0 1px 2px var(--ui-shadow)',
          color: textColor,
          fontSize: '13px',
          userSelect: 'none'
        }}
      >
        <div style={{ width: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          {icon}
        </div>
        <span ref={textRef} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontStyle: isLeaf ? 'italic' : 'normal' }}>
          {item.label}
        </span>
      </div>
      {laserPos && (
        <LaserFlyout pos={laserPos} color={textColor} background="var(--bg-secondary)" icon={icon} name={item.label} isItalic={isLeaf} />
      )}
    </>
  )
}

/**
 * Renders one active `ExtensionTree` through the single unified virtualized pipeline.
 * Keyed by `tree.id` in `ExplorerPanel` so switching trees resets scroll and hook identity cleanly.
 */
const ExplorerTreeView: React.FC<{
  tree: ExtensionTree
  isPointerInside: boolean
  onRegisterActions: (actions: { isAnyExpanded: boolean; toggleExpandAll: () => void; toggleHideAll?: () => void; isAllVisible: boolean }) => void
}> = ({ tree, isPointerInside, onRegisterActions }) => {
  const useRevision = tree.useRevision ?? useNoopRevision
  const revision = useRevision()

  const hiddenNodeIds = useStore(state => state.hiddenNodeIds)
  const setHiddenNodeIds = useStore(state => state.setHiddenNodeIds)
  const hoveredNodeId = useStore(state => state.hoveredNodeId)
  const selectedNodeId = useStore(state => state.selectedNodeId)
  const hiddenSet = useMemo(() => new Set(hiddenNodeIds), [hiddenNodeIds])

  const expandedIds = useExplorerStore(state => state.expandedByTree[tree.id] ?? EmptyIds)
  const setTreeExpandedIds = useExplorerStore(state => state.setTreeExpandedIds)
  const expandTreeIds = useExplorerStore(state => state.expandTreeIds)
  const loadedTreeItems = useExplorerStore(state => state.loadedTrees[tree.id])
  const isLoading = useExplorerStore(state => Boolean(state.loadingTrees[tree.id]))
  const error = useExplorerStore(state => state.treeErrors[tree.id])
  const loadedChildren = useExplorerStore(state => state.loadedChildren)

  useEffect(() => {
    if (tree.load) {
      void useExplorerStore.getState().loadTree(tree)
    }
  }, [tree])

  const rootItems = useMemo(() => {
    void revision
    if (tree.getItems) return tree.getItems()
    return loadedTreeItems ?? tree.items ?? EmptyItems
  }, [tree, loadedTreeItems, revision])

  const getChildren = useMemo(() => {
    return (item: ExtensionTreeItem): ExtensionTreeItem[] | undefined =>
      loadedChildren[`${tree.id}:${item.id}`] ?? item.children
  }, [loadedChildren, tree.id])

  // Selection path: shown even when a folder on it is closed
  const selectionPeek = useMemo(() => {
    if (!selectedNodeId) return EmptySet
    const chain = findItemChain(rootItems, selectedNodeId, getChildren)
    return chain && chain.length > 1 ? new Set(chain.map(i => i.id)) : EmptySet
  }, [selectedNodeId, rootItems, getChildren])

  const rows = useMemo(
    () => flattenTree(rootItems, asSet(expandedIds), getChildren, selectionPeek),
    [rootItems, expandedIds, getChildren, selectionPeek]
  )
  const rowIndex = useMemo(() => new Map(rows.map(r => [r.item.id, r.index])), [rows])

  const isAnyExpanded = expandedIds.length > 0
  const isAllVisible = hiddenNodeIds.length === 0

  // Sync header actions (Expand/Collapse All + optional Hide/Show All) to parent header
  useEffect(() => {
    const toggleExpandAll = () => {
      if (isAnyExpanded) {
        setTreeExpandedIds(tree.id, [])
        return
      }
      const ids: string[] = []
      const gather = (item: ExtensionTreeItem) => {
        const children = getChildren(item) ?? []
        if (children.some(c => (getChildren(c)?.length ?? 0) > 0) || (children.length > 0 && !tree.supportsVisibilityAll)) {
          ids.push(item.id)
        }
        children.forEach(gather)
      }
      rootItems.forEach(gather)
      // Fallback: if nothing had grandchildren, open all root folders
      if (ids.length === 0) {
        rootItems.forEach(item => {
          if ((getChildren(item)?.length ?? 0) > 0) ids.push(item.id)
        })
      }
      setTreeExpandedIds(tree.id, ids)
    }

    const toggleHideAll = tree.supportsVisibilityAll
      ? () => {
          clearSolo()
          if (isAllVisible) {
            if (tree.hideAll) {
              setHiddenNodeIds(tree.hideAll())
            } else {
              const allIds = new Set<string>()
              const gather = (item: ExtensionTreeItem) => {
                resolveItemEntityIds(item).forEach(id => allIds.add(id))
                getChildren(item)?.forEach(gather)
              }
              rootItems.forEach(gather)
              setHiddenNodeIds(Array.from(allIds))
            }
          } else {
            setHiddenNodeIds([])
          }
        }
      : undefined

    onRegisterActions({ isAnyExpanded, toggleExpandAll, toggleHideAll, isAllVisible })
  }, [isAnyExpanded, isAllVisible, tree, rootItems, getChildren, setTreeExpandedIds, setHiddenNodeIds, onRegisterActions])

  // Auto-expand ancestor folders when an entity is selected
  useEffect(() => {
    if (!selectedNodeId) return
    const chain = findItemChain(rootItems, selectedNodeId, getChildren)
    if (!chain || chain.length <= 1) return
    const ancestorIds = chain.slice(0, -1).map(item => item.id)
    expandTreeIds(tree.id, ancestorIds)
  }, [selectedNodeId, rootItems, getChildren, tree.id, expandTreeIds])

  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(0)

  useLayoutEffect(() => {
    const container = scrollContainerRef.current
    if (!container) return
    setViewportHeight(container.clientHeight)
    const observer = new ResizeObserver(() => setViewportHeight(container.clientHeight))
    observer.observe(container)
    return () => observer.disconnect()
  }, [isLoading, error])

  const contentHeight = PAD_TOP + rows.length * ROW_H + PAD_BOTTOM
  const top = Math.max(0, Math.min(scrollTop, Math.max(0, contentHeight - viewportHeight)))
  const first = Math.max(0, Math.floor((top - PAD_TOP) / ROW_H) - OVERSCAN)
  const last = Math.min(rows.length, Math.ceil((top + viewportHeight - PAD_TOP) / ROW_H) + OVERSCAN)
  const stuck = useMemo(() => stuckFolders(rows, top), [rows, top])

  const guides = useMemo(() => {
    const folders = new Set<FlatRow>()
    if (first < last) {
      for (let r: FlatRow | undefined = rows[first]; r; r = r.parent >= 0 ? rows[r.parent] : undefined) {
        if (r.isOpenFolder) folders.add(r)
      }
      for (let i = first; i < last; i++) if (rows[i].isOpenFolder) folders.add(rows[i])
    }
    return [...folders]
  }, [rows, first, last])

  // Auto-scroll selected item into view once per selection
  const scrolledForRef = useRef<string | null>(null)
  useEffect(() => {
    if (!selectedNodeId) {
      scrolledForRef.current = null
      return
    }
    if (scrolledForRef.current === selectedNodeId) return
    const matchingRow = rows.find(r =>
      r.item.id === selectedNodeId ||
      r.item.key === selectedNodeId ||
      resolveItemEntityIds(r.item).includes(selectedNodeId)
    )
    const container = scrollContainerRef.current
    if (!matchingRow || !container) return
    scrolledForRef.current = selectedNodeId
    const index = matchingRow.index
    if (stuckFolders(rows, container.scrollTop).some(p => p.row.index === index)) return
    const y = rowTop(index)
    const minTop = y - rows[index].level * ROW_H
    const maxTop = y + ROW_H - container.clientHeight
    if (container.scrollTop > minTop) container.scrollTo({ top: minTop, behavior: 'smooth' })
    else if (container.scrollTop < maxTop) container.scrollTo({ top: maxTop, behavior: 'smooth' })
  }, [selectedNodeId, rows])

  // Drag-to-scroll support
  const isDraggingRef = useRef(false)
  const startYRef = useRef(0)
  const startScrollTopRef = useRef(0)
  const hasDraggedRef = useRef(false)

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const target = e.target as HTMLElement
    if (target.closest('.vis-toggle-btn, .tree-guide-line, [data-no-drag]')) return
    isDraggingRef.current = true
    hasDraggedRef.current = false
    startYRef.current = e.clientY
    if (scrollContainerRef.current) startScrollTopRef.current = scrollContainerRef.current.scrollTop
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current || !scrollContainerRef.current) return
    const deltaY = e.clientY - startYRef.current
    if (!hasDraggedRef.current && Math.abs(deltaY) > 3) {
      hasDraggedRef.current = true
      try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* ignore */ }
      scrollContainerRef.current.style.cursor = 'grabbing'
      scrollContainerRef.current.style.userSelect = 'none'
    }
    if (hasDraggedRef.current) {
      scrollContainerRef.current.scrollTop = startScrollTopRef.current - deltaY
    }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return
    isDraggingRef.current = false
    if (scrollContainerRef.current) {
      scrollContainerRef.current.style.cursor = ''
      scrollContainerRef.current.style.userSelect = ''
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    } catch { /* ignore */ }
  }

  const handleClickCapture = (e: React.MouseEvent) => {
    if (hasDraggedRef.current) {
      e.stopPropagation()
      e.preventDefault()
      hasDraggedRef.current = false
    }
  }

  // External hover peek (pure derivation from scroll/viewport state — zero setState in effects)
  // Where the hovered item's path should show when its row isn't plainly visible
  const peekFor = useCallback((targetId: string): Peek => {
    const none = NoPeek
    if (viewportHeight <= 0) return none

    const chain = findItemChain(rootItems, targetId, getChildren)
    if (!chain || chain.length === 0) return none

    let anchorIndex = -1
    for (let i = chain.length - 1; i >= 0; i--) {
      if (rowIndex.has(chain[i].id)) {
        anchorIndex = i
        break
      }
    }
    if (anchorIndex < 0) return none

    const shownChain = chain.slice(0, anchorIndex + 1)
    // Path below the deepest visible row (inside a closed folder), down to the hovered item
    const hiddenRows: PeekRow[] = chain.slice(anchorIndex + 1).map((item, i) => ({ item, level: anchorIndex + 1 + i }))
    const isInsideClosedFolder = hiddenRows.length > 0
    const trailIds = isInsideClosedFolder ? shownChain.map(n => n.id) : EmptyIds

    const pinned = stuckFolders(rows, top)
    const pinnedIds = new Set(pinned.map(p => p.row.item.id))
    const coveredTo = pinned.reduce((m, p) => Math.max(m, p.y - top + ROW_H), 0)
    const hiddenSide = (id: string): 'top' | 'bottom' | null => {
      if (pinnedIds.has(id)) return null
      const idx = rowIndex.get(id)
      if (idx === undefined) return 'top'
      const centerY = rowTop(idx) - top + ROW_H / 2
      if (centerY < coveredTo) return 'top'
      if (centerY > viewportHeight) return 'bottom'
      return null
    }

    const side = hiddenSide(shownChain[anchorIndex].id)
    if (!side) {
      const float = isInsideClosedFolder
        ? { top: rowTop((rowIndex.get(shownChain[anchorIndex].id) ?? 0) + 1), rows: hiddenRows }
        : null
      return { trailIds, stack: null, float }
    }

    const stackRows = [
      ...shownChain
        .map((item, level) => ({ item, level }))
        .filter(({ item }, i) => side === 'top' || i === shownChain.length - 1 || hiddenSide(item.id) !== null),
      ...hiddenRows
    ]

    return { trailIds, stack: { side, rows: stackRows }, float: null }
  }, [viewportHeight, rootItems, getChildren, rows, rowIndex, top])

  const hoverPeek = useMemo(
    () => (hoveredNodeId && !isPointerInside ? peekFor(hoveredNodeId) : NoPeek),
    [hoveredNodeId, isPointerInside, peekFor]
  )

  useEffect(() => {
    const prev = useExplorerStore.getState().hoverTrailIds
    const next = hoverPeek.trailIds
    if (prev.length !== next.length || prev.some((id, i) => id !== next[i])) {
      useExplorerStore.setState({ hoverTrailIds: next })
    }
  }, [hoverPeek.trailIds])

  const hoverStack = hoverPeek.stack
  const hoverFloat = hoverPeek.float

  if (isLoading) {
    return (
      <div style={{ padding: '12px', fontSize: '12px', color: 'var(--text-secondary)' }}>
        Loading contents…
      </div>
    )
  }

  if (error) {
    return (
      <div style={{ padding: '12px', fontSize: '12px', color: 'var(--text-danger)' }}>
        {error}
      </div>
    )
  }

  return (
    <>
      <div
        ref={scrollContainerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClickCapture={handleClickCapture}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: 0 }}
      >
        <HiddenSetContext.Provider value={hiddenSet}>
          {/* Stuck folder copies */}
          <div style={{ position: 'sticky', top: 0, height: 0, zIndex: 15 }}>
            {stuck.map(({ row, y }) => (
              <UnifiedTreeRow
                key={row.item.id}
                treeId={tree.id}
                item={row.item}
                resolvedChildren={getChildren(row.item)}
                level={row.level}
                top={y - top}
                stuck
              />
            ))}
          </div>

          <div style={{ position: 'relative', height: `${contentHeight}px` }}>
            {guides.map(r => (
              <GuideSegment
                key={r.item.id}
                label={r.item.label}
                hover={getHoverTarget(r.item, getChildren(r.item))}
                onCollapse={() => useExplorerStore.getState().toggleTreeNodeExpansion(tree.id, r.item.id)}
                top={rowTop(r.index + 1)}
                height={(r.end - r.index - 1) * ROW_H}
                left={r.level * INDENT}
              />
            ))}

            {rows.slice(first, last).map(r => (
              <UnifiedTreeRow
                key={r.item.id}
                treeId={tree.id}
                item={r.item}
                resolvedChildren={getChildren(r.item)}
                level={r.level}
                top={rowTop(r.index)}
              />
            ))}

            {hoverFloat && (
              <div
                style={{
                  position: 'absolute',
                  top: `${hoverFloat.top}px`,
                  left: 0,
                  right: 0,
                  zIndex: 10,
                  pointerEvents: 'none',
                  display: 'flex',
                  flexDirection: 'column'
                }}
              >
                {hoverFloat.rows.map(({ item, level }, i) => (
                  <HoverStackRow
                    key={item.id}
                    treeId={tree.id}
                    item={item}
                    level={level}
                    isAnchor={i === hoverFloat.rows.length - 1}
                    stackKey={`float:${hoverFloat.top}:${hoverFloat.rows.map(r => r.item.id).join('|')}`}
                  />
                ))}
              </div>
            )}
          </div>
        </HiddenSetContext.Provider>
      </div>

      {hoverStack && <PeekStack treeId={tree.id} stack={hoverStack} />}
    </>
  )
}

/** Path pinned to the top or bottom edge of the tree viewport (display only) */
const PeekStack = ({ treeId, stack }: { treeId: string; stack: PeekStackData }) => (
  <div
    style={{
      position: 'absolute',
      left: 0,
      right: 0,
      [stack.side]: 0,
      zIndex: 20,
      pointerEvents: 'none',
      display: 'flex',
      flexDirection: stack.side === 'top' ? 'column' : 'column-reverse',
      [stack.side === 'top' ? 'borderBottom' : 'borderTop']: '1px solid var(--tree-guide-hover)'
    }}
  >
    {stack.rows.map(({ item, level }, i) => (
      <HoverStackRow
        key={item.id}
        treeId={treeId}
        item={item}
        level={level}
        isAnchor={i === stack.rows.length - 1}
        stackKey={`${stack.side}:${stack.rows.map(r => r.item.id).join('|')}`}
      />
    ))}
  </div>
)

interface GroupedTreeEntry {
  tree: ExtensionTree
  groupId: string
  groupLabel: string
}

interface TreeSourceGroup {
  id: string
  label: string
  order: number
  trees: ExtensionTree[]
}

/**
 * Domain-agnostic Explorer host.
 * Renders every extension's `explorerTrees` through one single unified virtualized tree pipeline,
 * with a primary Source picker and an optional secondary "Arranged by" picker when a source
 * exposes multiple arrangements (ADR 0017).
 */
export const ExplorerPanel = () => {
  const activeExtensions = useActiveExtensions()
  const activeTreeId = useExplorerStore(state => state.activeTreeId)
  const setActiveTreeId = useExplorerStore(state => state.setActiveTreeId)
  const lastTreeByGroupRef = useRef<Record<string, string>>({})

  const groupedEntries = useMemo(() => {
    const list: GroupedTreeEntry[] = []
    for (const ext of activeExtensions) {
      if (!ext.explorerTrees) continue
      const defaultGroupLabel = ext.name ?? ext.label ?? ext.id
      for (const tree of ext.explorerTrees) {
        list.push({
          tree,
          groupId: tree.groupId ?? ext.id,
          groupLabel: tree.groupLabel ?? defaultGroupLabel
        })
      }
    }
    return list.sort(
      (a, b) =>
        (a.tree.order ?? 999) - (b.tree.order ?? 999) ||
        a.tree.label.localeCompare(b.tree.label)
    )
  }, [activeExtensions])

  const sourceGroups = useMemo<TreeSourceGroup[]>(() => {
    const map = new Map<string, TreeSourceGroup>()
    for (const entry of groupedEntries) {
      const existing = map.get(entry.groupId)
      const order = entry.tree.order ?? 999
      if (existing) {
        existing.trees.push(entry.tree)
        if (order < existing.order) existing.order = order
      } else {
        map.set(entry.groupId, {
          id: entry.groupId,
          label: entry.groupLabel,
          order,
          trees: [entry.tree]
        })
      }
    }
    return [...map.values()].sort(
      (a, b) => a.order - b.order || a.label.localeCompare(b.label)
    )
  }, [groupedEntries])

  const activeEntry = useMemo(
    () => groupedEntries.find(e => e.tree.id === activeTreeId) ?? groupedEntries[0] ?? null,
    [groupedEntries, activeTreeId]
  )
  const activeTree = activeEntry?.tree ?? null

  const activeGroup = useMemo(
    () =>
      activeEntry
        ? sourceGroups.find(g => g.id === activeEntry.groupId) ?? sourceGroups[0] ?? null
        : sourceGroups[0] ?? null,
    [activeEntry, sourceGroups]
  )

  useEffect(() => {
    if (activeEntry) {
      lastTreeByGroupRef.current[activeEntry.groupId] = activeEntry.tree.id
    }
  }, [activeEntry])

  const handleSelectSourceGroup = useCallback(
    (nextGroupId: string) => {
      const group = sourceGroups.find(g => g.id === nextGroupId)
      if (!group || group.trees.length === 0) return
      const rememberedId = lastTreeByGroupRef.current[nextGroupId]
      const target = group.trees.find(t => t.id === rememberedId) ?? group.trees[0]
      setActiveTreeId(target.id)
    },
    [sourceGroups, setActiveTreeId]
  )

  const [isPointerInside, setIsPointerInside] = useState(false)
  const [headerActions, setHeaderActions] = useState<{
    isAnyExpanded: boolean
    toggleExpandAll: () => void
    toggleHideAll?: () => void
    isAllVisible: boolean
  }>({ isAnyExpanded: false, toggleExpandAll: () => {}, isAllVisible: true })

  return (
    <div
      style={{ height: '100%', display: 'flex', flexDirection: 'column' }}
      onPointerEnter={() => setIsPointerInside(true)}
      onPointerLeave={() => setIsPointerInside(false)}
    >
      <div style={{ padding: '4px 8px', backgroundColor: 'var(--bg-header)', borderBottom: '1px solid var(--ui-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', fontFamily: 'var(--font-ui)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: 1, minWidth: 0 }}>
          <div
            style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0, cursor: activeTree ? 'pointer' : 'default', userSelect: 'none' }}
            onClick={activeTree ? headerActions.toggleExpandAll : undefined}
            title={headerActions.isAnyExpanded ? 'Collapse all' : 'Expand hierarchy'}
          >
            <RegionIcon
              size={14}
              isExpanded={headerActions.isAnyExpanded}
              color={headerActions.isAnyExpanded ? 'var(--tree-icon-open)' : 'var(--tree-icon)'}
            />
          </div>
          {sourceGroups.length > 1 && activeGroup ? (
            <div className="ctl ctl-select-wrap" style={{ flex: 1, minWidth: 0 }}>
              <select
                aria-label="Explorer source"
                className="ctl-select"
                value={activeGroup.id}
                onChange={(e) => handleSelectSourceGroup(e.target.value)}
                style={{ width: '100%', minWidth: 0, height: '24px', fontSize: '12px' }}
              >
                {sourceGroups.map(group => (
                  <option key={group.id} value={group.id}>{group.label}</option>
                ))}
              </select>
              <ChevronDown size={13} className="ctl-select-chevron" aria-hidden="true" />
            </div>
          ) : (
            <h3
              style={{ margin: 0, fontSize: 'var(--text-xs)', fontWeight: 'var(--font-weight-medium)', textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--text-primary)', cursor: activeTree ? 'pointer' : 'default', userSelect: 'none' }}
              onClick={activeTree ? headerActions.toggleExpandAll : undefined}
              title={headerActions.isAnyExpanded ? 'Collapse all' : 'Expand hierarchy'}
            >
              {activeGroup?.label ?? 'Explorer'}
            </h3>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
          {headerActions.toggleHideAll && (
            <div
              onClick={headerActions.toggleHideAll}
              style={{ cursor: 'pointer', padding: '4px', opacity: 0.85, display: 'inline-flex', alignItems: 'center' }}
              title={headerActions.isAllVisible ? 'Hide All' : 'Show All'}
            >
              {headerActions.isAllVisible ? <ViewIcon size={14} color="var(--text-primary)" /> : <ViewOffIcon size={14} color="var(--text-secondary)" />}
            </div>
          )}
          <IconButton
            icon={Settings}
            label="Explorer settings"
            onTrigger={() => useLayoutStore.getState().openSettings('core.explorer')}
          />
        </div>
      </div>

      {activeGroup && activeGroup.trees.length > 1 && activeTree && (
        <div style={{ padding: '4px 8px', backgroundColor: 'var(--bg-header)', borderBottom: '1px solid var(--ui-border)', display: 'flex', alignItems: 'center', gap: '6px', fontFamily: 'var(--font-ui)' }}>
          <span style={{ fontSize: '11px', color: 'var(--text-secondary)', whiteSpace: 'nowrap', flexShrink: 0 }}>
            Arranged by
          </span>
          <div className="ctl ctl-select-wrap" style={{ flex: 1, minWidth: 0 }}>
            <select
              aria-label="Explorer arrangement"
              className="ctl-select"
              value={activeTree.id}
              onChange={(e) => setActiveTreeId(e.target.value)}
              style={{ width: '100%', minWidth: 0, height: '22px', fontSize: '11.5px' }}
            >
              {activeGroup.trees.map(tree => (
                <option key={tree.id} value={tree.id}>
                  {tree.arrangementLabel ?? tree.label}
                </option>
              ))}
            </select>
            <ChevronDown size={12} className="ctl-select-chevron" aria-hidden="true" />
          </div>
        </div>
      )}

      <div style={{ flex: 1, minHeight: 0, position: 'relative', display: 'flex', flexDirection: 'column' }}>
        {!activeTree ? (
          <div style={{ padding: '12px', fontSize: '12px', color: 'var(--text-secondary)' }}>
            No Explorer trees contributed by active extensions.
          </div>
        ) : (
          <ExplorerTreeView
            key={activeTree.id}
            tree={activeTree}
            isPointerInside={isPointerInside}
            onRegisterActions={setHeaderActions}
          />
        )}
      </div>
    </div>
  )
}
