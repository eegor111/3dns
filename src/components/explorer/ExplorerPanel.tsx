import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useContext, createContext } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, FileText } from 'lucide-react';
import { useStore, hoverEntity } from '../../store/useStore';
import { hierarchyData } from '../../store/entityRegistry';
import { areLinked, getEntityIdsByStructure } from '../../store/entityLinks';
import { useLayoutStore } from '../../store/layoutStore';
import { useActiveExtensions } from '../../store/extensionStore';
import type { ExtensionTree, ExtensionTreeItem } from '../../types/engine';
import { AssemblyIcon } from '../../components/icons/AssemblyIcon';
import { RegionIcon } from '../../components/icons/RegionIcon';
import { ViewIcon, ViewOffIcon } from '../../components/icons/ViewIcon';
import {
  getChunkStatus,
  computeIsHidden,
  toggleEntityVisibility,
  toggleEntitiesVisibility,
  canToggleAnyVisibility,
  isEntityHidden,
  toggleSolo,
  selectEntity,
  clearSolo,
  resolveNode,
  findAncestors
} from './explorerActions';
import { ANATOMY_TREE_ID, useExplorerStore } from './explorerStore';
import '../../components/controls/controls.css';

const HiddenSetContext = createContext<Set<string>>(new Set());
const EmptyPath: string[] = [];

/**
 * Laser flyout: extends a truncated row's full name outwards over the 3D canvas.
 * Positioned on top of the row it belongs to (viewport coordinates).
 */
const LaserFlyout = ({ pos, color, background, icon, name, isMesh }: {
  pos: { top: number; left: number; height: number },
  color: string,
  /** Opaque colour of the surface the row sits on; the hover tint is layered over it */
  background: string,
  icon: React.ReactNode,
  name: string,
  isMesh: boolean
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
      fontSize: '13px',
      // No fontFamily: it inherits the body font, same as the tree rows it extends
    }}
  >
    <div style={{ width: 14, height: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      {icon}
    </div>
    <span style={{ fontStyle: isMesh ? 'italic' : 'normal', paddingRight: '6px' }}>
      {name}
    </span>
  </div>,
  document.body
);

// --- Virtual list ------------------------------------------------------------
// The tree is flattened into the rows that are open, and only the rows on screen are mounted.
// Sticky folder headers and indent guide lines are computed from the flat list, not left to CSS.
const ROW_H = 26;
const INDENT = 12;
const PAD_TOP = 2;
const PAD_BOTTOM = 4;
/** Extra rows mounted above and below the viewport, so fast scrolling doesn't show gaps */
const OVERSCAN = 10;

interface FlatRow {
  node: any;
  level: number;
  /** Ancestor ids, root first (shared between siblings) */
  path: string[];
  index: number;
  /** Index after this row's last open descendant */
  end: number;
  parent: number;
  isOpenFolder: boolean;
}

/** getChunkStatus walks the whole subtree; cache it until chunks change */
let chunkCache = new WeakMap<object, 'core' | 'detail' | 'mixed'>();
let chunkCacheVersion = -1;
const cachedChunkStatus = (node: any, version: number) => {
  if (version !== chunkCacheVersion) { chunkCache = new WeakMap(); chunkCacheVersion = version; }
  let s = chunkCache.get(node);
  if (!s) { s = getChunkStatus(node); chunkCache.set(node, s); }
  return s;
};

const flattenTree = (
  systems: any[],
  expanded: Set<string>,
  skip: (n: any) => boolean,
  getChildren?: (n: unknown) => unknown[] | undefined
): FlatRow[] => {
  const rows: FlatRow[] = [];
  const walk = (node: any, level: number, path: string[], parent: number) => {
    if (skip(node)) return;
    const index = rows.length;
    const children = getChildren ? getChildren(node) : node.children;
    const isOpenFolder = !!children?.length && expanded.has(node.id);
    const row: FlatRow = { node, level, path, index, end: index + 1, parent, isOpenFolder };
    rows.push(row);
    if (isOpenFolder && children) {
      const childPath = [...path, node.id];
      for (const child of children) walk(child, level + 1, childPath, index);
      row.end = rows.length;
    }
  };
  systems.forEach(s => walk(s, 0, EmptyPath, -1));
  return rows;
};

const rowTop = (index: number) => PAD_TOP + index * ROW_H;



/**
 * Folders currently pinned to the top, like `position: sticky` would place them: an open folder at
 * level L sticks L rows below the top while its children are in view, and is pushed up by its own end.
 * `y` is in content coordinates. Only folders moved from their natural place are returned.
 */
const stuckFolders = (rows: FlatRow[], scrollTop: number): { row: FlatRow; y: number }[] => {
  const stuck: { row: FlatRow; y: number }[] = [];
  for (let level = 0; ; level++) {
    const line = scrollTop + level * ROW_H;
    const at = Math.floor((line - PAD_TOP) / ROW_H);
    if (at < 0 || at >= rows.length) break;
    let r: FlatRow | undefined = rows[at];
    while (r && r.level > level) r = r.parent >= 0 ? rows[r.parent] : undefined;
    if (!r || r.level !== level || !r.isOpenFolder) break;
    const y = Math.max(rowTop(r.index), Math.min(line, rowTop(r.end) - ROW_H));
    if (y > rowTop(r.index)) stuck.push({ row: r, y });
  }
  return stuck;
};

/** One Set per array instance (store arrays are replaced, never mutated), so lookups are O(1) */
const setCache = new WeakMap<readonly string[], Set<string>>();
const asSet = (ids: readonly string[]): Set<string> => {
  let s = setCache.get(ids);
  if (!s) { s = new Set(ids); setCache.set(ids, s); }
  return s;
};

/**
 * One explorer row, absolutely placed by the virtual list.
 * `top` is in its parent's coordinates; `stuck` rows are the copies pinned to the top.
 */
const TreeRow = React.memo(({ node, level, path, top, stuck = false }: { node: any, level: number, path: string[], top: number, stuck?: boolean }) => {
  // Granular boolean/primitive selectors prevent non-affected TreeNodes from re-rendering on hover/selection
  // Linked partner (e.g. the other side) of the selection / hover: drawn the same way
  const isLinkedSelected = useStore(state => state.linkEntities && areLinked(state.selectedNodeId, node.id));
  const isSelected = useStore(state => state.selectedNodeId === node.id) || isLinkedSelected;
  const isSelectedAncestor = useStore(state => state.selectedNodePath.includes(node.id));
  // Set lookup, not Array.includes: every row runs this on every store update
  const isExpanded = useStore(state => asSet(state.expandedNodeIds).has(node.id));
  const isGlobalHovered = useStore(state => state.hoveredNodeId === node.id || (state.linkEntities && areLinked(state.hoveredNodeId, node.id)));
  const isTrailHovered = useExplorerStore(state => asSet(state.hoverTrailIds).has(node.id));
  const editChunkMode = useStore(state => state.editChunkMode);
  const chunkVersion = useStore(state => state.chunkVersion);
  const chunkMode = useStore(state => state.chunkMode);

  const toggleNodeExpansion = useStore(state => state.toggleNodeExpansion);
  const bumpChunkVersion = useStore(state => state.bumpChunkVersion);

  const hiddenSet = useContext(HiddenSetContext);

  const isMesh = node.type === 'mesh';
  const hasChildren = node.children && node.children.length > 0;
  
  const currentPath = useMemo(() => [...path, node.id], [path, node.id]);

  const isHidden = useMemo(
    () => computeIsHidden(node, path, hiddenSet, chunkMode),
    [node, path, hiddenSet, chunkMode]
  );

  const textRef = useRef<HTMLSpanElement>(null);
  const [isRowHovered, setIsRowHovered] = useState(false);
  const isHovered = isRowHovered || isGlobalHovered;
  const [isLaserActive, setIsLaserActive] = useState(false);
  const [laserPos, setLaserPos] = useState<{ top: number; left: number; height: number } | null>(null);

  // Text area click: open/close immediately. The second click of a double click
  // (e.detail === 2) is ignored, so double-clicking only toggles once.
  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (e.detail > 1) return;
    if (hasChildren) toggleNodeExpansion(node.id);
  };

  // Double click triggers selection in Zustand (cyan highlight), Inspector, and camera framing
  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    selectEntity(node.id);
  };

  // Clicks inside the eye slot or chunk toggle must never reach the row's double-click
  const stopDoubleClick = (e: React.MouseEvent) => e.stopPropagation();

  const handleToggleVis = (e: React.MouseEvent) => {
    e.stopPropagation();
    // Hiding an open folder also closes it (only when the hide actually happens)
    const willHide = !isHidden && (!isUnloaded || editChunkMode);
    toggleEntityVisibility(node.id);
    if (willHide && hasChildren && isExpanded) toggleNodeExpansion(node.id);
  };

  // Right-click on the eye: solo this branch, or unsolo if it is the current solo target
  const handleSoloVis = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    toggleSolo(node.id);
  };

  // Right-click anywhere else on the row: open the entity command menu
  const handleOpenMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    useLayoutStore.getState().openEntityContextMenu(e.clientX, e.clientY, node.id);
  };

  // Memoize tri-state chunk status so it only recalculates when chunkVersion bumps
  const chunkStatus = cachedChunkStatus(node, chunkVersion);
  const isUnloaded = chunkMode === 'core' && chunkStatus === 'detail';

  const isCoreLocked = node.lock === 'core' || (node.locked && node.chunk === 'core');
  const isDetailLocked = node.lock === 'detail' || (node.locked && node.chunk === 'detail');
  const isLocked = isCoreLocked || isDetailLocked;

  const getNodeColor = () => {
    if (isSelected) return 'var(--accent-selection)';
    if (isHidden) return 'var(--text-secondary)';
    if (isUnloaded && !editChunkMode) return 'var(--text-secondary)';
    if (editChunkMode) {
      if (isCoreLocked) return 'var(--text-success)'; // Whitelisted Core
      if (isDetailLocked) return 'var(--text-danger)'; // Blacklisted Detail
      return 'var(--text-primary)'; // Toggleable / unlisted
    }
    return 'var(--text-primary)';
  };

  const handleToggleCore = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isLocked) return;
    
    // If it's pure core, we switch to detail. If it's detail or mixed, we promote all to core!
    const newChunk = chunkStatus === 'core' ? 'detail' : 'core';
    
    // Recursively apply to this node and all descendant meshes (skipping locked items),
    // remembering previous values so a failed save can be reverted
    const previousChunks = new Map<any, string>();
    const applyToAll = (n: any) => {
      const childCoreLocked = n.lock === 'core' || (n.locked && n.chunk === 'core');
      const childDetailLocked = n.lock === 'detail' || (n.locked && n.chunk === 'detail');
      if (n.type === 'mesh' && !childCoreLocked && !childDetailLocked) {
        previousChunks.set(n, n.chunk);
        n.chunk = newChunk;
      }
      n.children?.forEach(applyToAll);
    };
    applyToAll(node);
    
    // Notify all nodes to re-render with updated chunk colors across the entire hierarchy
    bumpChunkVersion();

    // Find the root system this node belongs to
    const rootSystem = hierarchyData.children.find((s: any) => s.id === currentPath[0]);

    if (rootSystem) {
      try {
        // Dev build only: read existing rules, modify them, and save back to chunk_rules.json
        const rulesRes = await fetch('/api/chunk-rules');
        if (!rulesRes.ok) throw new Error(`HTTP ${rulesRes.status}`);
        const rules = await rulesRes.json();

        const systemName = rootSystem.name;
        if (node.type === 'folder') {
          rules.blacklist_folders = rules.blacklist_folders || [];
          const folderKey = node.id || node.name;
          if (newChunk === 'detail') {
            if (!rules.blacklist_folders.includes(folderKey)) {
              rules.blacklist_folders.push(folderKey);
            }
          } else {
            rules.blacklist_folders = rules.blacklist_folders.filter(
              (f: string) => f !== folderKey && f !== node.name && f !== node.id
            );
          }
        } else {
          // Mesh: update whitelist_keywords or blacklist_patterns
          const baseKeyword = (node.name || node.id).replace(/\.(l|r)$/i, '').trim();
          if (newChunk === 'core') {
            rules.whitelist_keywords = rules.whitelist_keywords || {};
            rules.whitelist_keywords[systemName] = rules.whitelist_keywords[systemName] || [];
            if (!rules.whitelist_keywords[systemName].includes(baseKeyword)) {
              rules.whitelist_keywords[systemName].push(baseKeyword);
            }
            if (rules.blacklist_patterns) {
              rules.blacklist_patterns = rules.blacklist_patterns.filter((p: string) => !p.includes(baseKeyword));
            }
          } else {
            if (rules.whitelist_keywords?.[systemName]) {
              rules.whitelist_keywords[systemName] = rules.whitelist_keywords[systemName].filter(
                (k: string) => k.toLowerCase() !== baseKeyword.toLowerCase()
              );
            }
            const sysDefault = rules.system_defaults?.[systemName] || 'core';
            if (sysDefault === 'core') {
              rules.blacklist_patterns = rules.blacklist_patterns || [];
              const escaped = baseKeyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              const pattern = `^${escaped}(\\.[lr])?$`;
              if (!rules.blacklist_patterns.includes(pattern)) {
                rules.blacklist_patterns.push(pattern);
              }
            }
          }
        }

        // The endpoint only exists on the Vite dev server (vite.config.ts)
        const saveRes = await fetch('/api/save-chunk-rules', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rules })
        });
        if (!saveRes.ok) throw new Error(`HTTP ${saveRes.status}`);
        console.log(`Saved chunk rule for ${node.name} (${newChunk}) to chunk_rules.json`);
      } catch (err) {
        previousChunks.forEach((chunk, meshNode) => { meshNode.chunk = chunk; });
        bumpChunkVersion();
        console.error(`Failed to save chunk modification to chunk_rules.json; reverted in memory:`, err);
      }
    }
  };

  const isOpenFolder = hasChildren && isExpanded;

  return (
    <>
      <div
        data-node-id={node.id}
        className="tree-node-row"
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
        onContextMenu={handleOpenMenu}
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
          backgroundImage: (isSelected || isHovered || isTrailHovered) ? 'linear-gradient(var(--bg-hover), var(--bg-hover))' : 'none',
          color: getNodeColor(),
          borderRadius: '3px',
          userSelect: 'none',
          fontSize: '13px',
          boxShadow: isOpenFolder ? '0 1px 2px var(--ui-shadow)' : 'none',
          opacity: isUnloaded ? 0.35 : 1
        }}
        onMouseEnter={(e) => {
          setIsRowHovered(true);
          hoverEntity(node.id);
          
          // Chunk toggle blocks lasering!
          if (editChunkMode) return;

          // Check if text is truncated / overflowing
          if (textRef.current && textRef.current.scrollWidth > textRef.current.clientWidth + 1) {
            const rect = e.currentTarget.getBoundingClientRect();
            setLaserPos({ top: rect.top, left: rect.left, height: rect.height });
            setIsLaserActive(true);
          }
        }}
        onMouseLeave={() => {
          setIsRowHovered(false);
          hoverEntity(null);
          setIsLaserActive(false);
          setLaserPos(null);
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', overflow: 'hidden', flex: 1, height: '100%' }}>
          {/* Eye slot (full row height): morphs into the view toggle on row hover, resting icon otherwise.
              Left-click = hide/show, right-click = solo/unsolo */}
          <div
            className="vis-toggle-btn"
            onClick={handleToggleVis}
            onDoubleClick={stopDoubleClick}
            onContextMenu={handleSoloVis}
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
              isUnloaded
                ? "Detail chunk (not loaded in RAM while Core mode is active)"
                : isHidden 
                  ? "Hidden (Click to Show, Right-click to Solo)" 
                  : isHovered 
                    ? "Click to Hide, Right-click to Solo" 
                    : hasChildren 
                      ? (isExpanded ? "Region (Expanded)" : "Region (Collapsed)") 
                      : isMesh 
                        ? "Mesh Structure" 
                        : ""
            }
          >
            {isHovered ? (
              isHidden ? (
                <ViewOffIcon size={14} color="var(--text-secondary)" />
              ) : (
                <ViewIcon size={14} color={isSelected ? 'var(--accent-selection)' : (isUnloaded ? 'var(--text-secondary)' : 'var(--text-primary)')} />
              )
            ) : hasChildren ? (
              <RegionIcon 
                size={14} 
                isExpanded={isExpanded}
                color={isSelected || isSelectedAncestor ? 'var(--accent-selection)' : (isHidden || isUnloaded ? 'var(--text-secondary)' : (isExpanded ? 'var(--tree-icon-open)' : 'var(--tree-icon)'))} 
              />
            ) : isMesh ? (
              <AssemblyIcon 
                size={14} 
                color={isSelected || isSelectedAncestor ? 'var(--accent-selection)' : (isHidden || isUnloaded ? 'var(--text-secondary)' : 'var(--tree-icon-leaf)')} 
              />
            ) : (
              <span style={{ width: 14 }} />
            )}
          </div>
          
          <span 
            ref={textRef}
            title={isUnloaded ? "Detail chunk (not loaded in RAM while Core mode is active)" : undefined}
            style={{ 
              whiteSpace: 'nowrap', 
              overflow: 'hidden', 
              textOverflow: 'ellipsis',
              fontStyle: isMesh ? 'italic' : 'normal',
              color: getNodeColor()
            }}
          >
            {node.name}
          </span>
        </div>
        
        {/* Right Actions: ONLY Chunk toggle appears here when in editChunkMode! Zero buttons when normal */}
        {editChunkMode && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
            <div 
              onClick={handleToggleCore}
              onDoubleClick={stopDoubleClick}
              style={{ 
                padding: '0 4px', 
                cursor: isLocked ? 'not-allowed' : 'pointer', 
                opacity: isLocked ? 0.35 : (isSelected ? 1 : 0.8) 
              }}
              title={
                isCoreLocked 
                  ? "Locked to CORE (Protected by Whitelist)" 
                  : isDetailLocked 
                    ? "Locked to DETAIL (Hard Barrier / Blacklist)" 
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
          </div>
        )}
      </div>

      {/* Laser Flyout: Single Row Extension Outwards over the 3D Canvas on hover */}
      {isLaserActive && laserPos && !editChunkMode && (
        <LaserFlyout
          pos={laserPos}
          color={getNodeColor()}
          background={isOpenFolder ? 'var(--bg-secondary)' : 'var(--bg-module)'}
          name={node.name}
          isMesh={isMesh}
          icon={hasChildren ? (
            <RegionIcon size={14} isExpanded={isExpanded} color={isSelected || isSelectedAncestor ? 'var(--accent-selection)' : (isHidden ? 'var(--text-secondary)' : (isExpanded ? 'var(--tree-icon-open)' : 'var(--tree-icon)'))} />
          ) : isMesh ? (
            <AssemblyIcon size={14} color={isSelected || isSelectedAncestor ? 'var(--accent-selection)' : (isHidden ? 'var(--text-secondary)' : 'var(--tree-icon-leaf)')} />
          ) : null}
        />
      )}

    </>
  );
});

/**
 * Indent guide for an open folder: a click target in the gutter beside its children
 * (collapses the folder) and a tint over the group while the folder is hovered.
 */
const GuideSegment = React.memo(({
  node,
  top,
  height,
  left,
  label,
  hoverId,
  onCollapse
}: {
  node: any,
  top: number,
  height: number,
  left: number,
  label?: string,
  hoverId?: string | null,
  onCollapse?: () => void
}) => {
  const resolvedHoverId = hoverId === undefined ? node.id : hoverId;
  const isGlobalHovered = useStore(state =>
    resolvedHoverId !== null &&
    (state.hoveredNodeId === resolvedHoverId || (state.linkEntities && areLinked(state.hoveredNodeId, resolvedHoverId)))
  );
  const toggleNodeExpansion = useStore(state => state.toggleNodeExpansion);
  const displayName = label ?? node.name;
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
          e.stopPropagation();
          if (onCollapse) onCollapse();
          else toggleNodeExpansion(node.id);
        }}
        onMouseEnter={() => { if (resolvedHoverId) hoverEntity(resolvedHoverId); }}
        onMouseLeave={() => { if (resolvedHoverId) hoverEntity(null); }}
        title={`Click to collapse ${displayName}`}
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
  );
});

/**
 * Row for contributed Explorer trees. Capabilities are decided per item:
 * - items with `key` act on 3D (hover, select, visibility eye, solo, context menu)
 * - items without `key` just expand or open their target panel ref cleanly
 */
const ContributedTreeRow = React.memo(({
  treeId,
  item,
  resolvedChildren,
  level,
  top,
  stuck = false
}: {
  treeId: string;
  item: ExtensionTreeItem;
  resolvedChildren?: ExtensionTreeItem[];
  level: number;
  top: number;
  stuck?: boolean;
}) => {
  const keyEntityIds = useMemo(
    () => item.entityIds ?? (item.key ? getEntityIdsByStructure(item.key) : []),
    [item.entityIds, item.key]
  );
  const primaryEntityId = keyEntityIds[0] ?? null;
  const hasKey = keyEntityIds.length > 0;

  const isSelected = useStore(state =>
    primaryEntityId !== null &&
    (state.selectedNodeId === primaryEntityId || (state.linkEntities && areLinked(state.selectedNodeId, primaryEntityId)))
  );
  const isGlobalHovered = useStore(state =>
    primaryEntityId !== null &&
    (state.hoveredNodeId === primaryEntityId || (state.linkEntities && areLinked(state.hoveredNodeId, primaryEntityId)))
  );
  const chunkMode = useStore(state => state.chunkMode);
  const hiddenSet = useContext(HiddenSetContext);
  const isHidden = useMemo(() => {
    void hiddenSet;
    void chunkMode;
    return hasKey && keyEntityIds.every(eid => isEntityHidden(eid));
  }, [hasKey, keyEntityIds, hiddenSet, chunkMode]);

  const openTarget = item.open;
  const currentPanelRef = useLayoutStore(state => (openTarget ? state.panelRefs[openTarget.panel]?.ref : undefined));
  const isOpenTarget = Boolean(
    openTarget &&
    currentPanelRef &&
    (currentPanelRef === openTarget.ref ||
      currentPanelRef.startsWith(`${openTarget.ref}#`) ||
      currentPanelRef.startsWith(`${openTarget.ref}?`))
  );

  const isExpanded = useExplorerStore(state => asSet(state.expandedByTree[treeId] ?? EmptyPath).has(item.id));
  const isLoadingChildren = useExplorerStore(state => Boolean(state.loadingChildren[`${treeId}:${item.id}`]));
  const hasChildren = Boolean(item.hasChildren || (resolvedChildren && resolvedChildren.length > 0));

  const textRef = useRef<HTMLSpanElement>(null);
  const [isRowHovered, setIsRowHovered] = useState(false);
  const isHovered = isRowHovered || isGlobalHovered;
  const [laserPos, setLaserPos] = useState<{ top: number; left: number; height: number } | null>(null);

  const toggleExpand = () => {
    useExplorerStore.getState().toggleTreeNodeExpansion(treeId, item.id);
    if (!isExpanded && item.loadChildren && !resolvedChildren) {
      useExplorerStore.getState().loadItemChildren(treeId, item);
    }
  };

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (openTarget) {
      useLayoutStore.getState().openPanel(openTarget.panel, openTarget.ref);
      if (hasChildren && !isExpanded) toggleExpand();
      return;
    }
    if (hasChildren) {
      if (e.detail > 1) return;
      toggleExpand();
      return;
    }
    if (primaryEntityId) {
      selectEntity(primaryEntityId);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (primaryEntityId && !openTarget) {
      selectEntity(primaryEntityId);
    }
  };

  const stopDoubleClick = (e: React.MouseEvent) => e.stopPropagation();

  const handleToggleVis = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!hasKey || !canToggleAnyVisibility(keyEntityIds)) return;
    toggleEntitiesVisibility(keyEntityIds);
  };

  const handleSoloVis = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (primaryEntityId) toggleSolo(primaryEntityId);
  };

  const handleOpenMenu = (e: React.MouseEvent) => {
    if (!primaryEntityId) return;
    e.preventDefault();
    e.stopPropagation();
    useLayoutStore.getState().openEntityContextMenu(e.clientX, e.clientY, primaryEntityId);
  };

  const getRowColor = () => {
    if (isSelected) return 'var(--accent-selection)';
    if (isHidden) return 'var(--text-secondary)';
    if (isOpenTarget) return 'var(--text-interactive)';
    return 'var(--text-primary)';
  };

  const restingIcon = hasChildren ? (
    <RegionIcon
      size={14}
      isExpanded={isExpanded}
      color={isSelected || isOpenTarget ? getRowColor() : (isHidden ? 'var(--text-secondary)' : (isExpanded ? 'var(--tree-icon-open)' : 'var(--tree-icon)'))}
    />
  ) : hasKey ? (
    <AssemblyIcon
      size={14}
      color={isSelected ? 'var(--accent-selection)' : (isHidden ? 'var(--text-secondary)' : 'var(--tree-icon-leaf)')}
    />
  ) : openTarget ? (
    <FileText size={13} color={isOpenTarget ? 'var(--text-interactive)' : 'var(--text-secondary)'} />
  ) : (
    <span style={{ width: 14 }} />
  );

  const eyeIcon = isHidden ? (
    <ViewOffIcon size={14} color="var(--text-secondary)" />
  ) : (
    <ViewIcon size={14} color={isSelected ? 'var(--accent-selection)' : 'var(--text-primary)'} />
  );

  const isOpenFolder = hasChildren && isExpanded;

  return (
    <>
      <div
        data-node-id={item.id}
        className="tree-node-row"
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
        onContextMenu={hasKey ? handleOpenMenu : undefined}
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
          backgroundImage: (isSelected || isHovered || isOpenTarget) ? 'linear-gradient(var(--bg-hover), var(--bg-hover))' : 'none',
          color: getRowColor(),
          borderRadius: '3px',
          userSelect: 'none',
          fontSize: '13px',
          boxShadow: isOpenFolder ? '0 1px 2px var(--ui-shadow)' : 'none'
        }}
        onMouseEnter={(e) => {
          setIsRowHovered(true);
          if (primaryEntityId) hoverEntity(primaryEntityId);
          if (textRef.current && textRef.current.scrollWidth > textRef.current.clientWidth + 1) {
            const rect = e.currentTarget.getBoundingClientRect();
            setLaserPos({ top: rect.top, left: rect.left, height: rect.height });
          }
        }}
        onMouseLeave={() => {
          setIsRowHovered(false);
          if (primaryEntityId) hoverEntity(null);
          setLaserPos(null);
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', overflow: 'hidden', flex: 1, height: '100%' }}>
          {hasKey ? (
            <div
              className="vis-toggle-btn"
              onClick={handleToggleVis}
              onDoubleClick={stopDoubleClick}
              onContextMenu={handleSoloVis}
              style={{
                width: 22,
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                cursor: 'pointer'
              }}
              title={isHidden ? 'Hidden (Click to Show, Right-click to Solo)' : (isHovered ? 'Click to Hide, Right-click to Solo' : item.label)}
            >
              {isHovered ? eyeIcon : restingIcon}
            </div>
          ) : (
            <div
              onClick={(e) => {
                if (!hasChildren) return;
                e.stopPropagation();
                toggleExpand();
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
            style={{
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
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
      </div>

      {laserPos && (
        <LaserFlyout
          pos={laserPos}
          color={getRowColor()}
          background={isOpenFolder ? 'var(--bg-secondary)' : 'var(--bg-module)'}
          name={item.label}
          isMesh={false}
          icon={hasChildren ? restingIcon : (openTarget ? restingIcon : null)}
        />
      )}
    </>
  );
});


/**
 * Display-only row used by the 3D hover stack. Mirrors the sticky folder row look;
 * indentation matches the tree (12px per level, 22px icon slot).
 */
const HoverStackRow = ({ node, level, isAnchor, stackKey }: { node: any, level: number, isAnchor: boolean, stackKey: string }) => {
  const isExpanded = useStore(state => asSet(state.expandedNodeIds).has(node.id));
  const hasChildren = node.children && node.children.length > 0;
  const isMesh = node.type === 'mesh';

  // The hovered (anchor) row lasers out its full name when truncated, like a hovered tree row.
  // Re-measured whenever the stack's side or rows change (stackKey), since that moves this row.
  const rowRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [laserPos, setLaserPos] = useState<{ top: number; left: number; height: number } | null>(null);
  useLayoutEffect(() => {
    let next: { top: number; left: number; height: number } | null = null;
    if (isAnchor && rowRef.current && textRef.current && textRef.current.scrollWidth > textRef.current.clientWidth + 1) {
      const rect = rowRef.current.getBoundingClientRect();
      // Flyout's icon box starts 4px in; align it with this row's icon slot
      next = { top: rect.top, left: rect.left + level * 12, height: rect.height };
    }
    setLaserPos(next);
  }, [isAnchor, level, stackKey]);

  const icon = hasChildren ? (
    <RegionIcon size={14} isExpanded={isExpanded} color={isExpanded ? 'var(--tree-icon-open)' : 'var(--tree-icon)'} />
  ) : isMesh ? (
    <AssemblyIcon size={14} color="var(--tree-icon-leaf)" />
  ) : null;

  return (
    <>
    <div
      ref={rowRef}
      style={{
        display: 'flex',
        alignItems: 'center',
        height: '26px',
        paddingLeft: `${level * 12}px`,
        paddingRight: '4px',
        backgroundColor: 'var(--bg-secondary)',
        backgroundImage: isAnchor ? 'linear-gradient(var(--bg-hover), var(--bg-hover))' : 'none',
        boxShadow: '0 1px 2px var(--ui-shadow)',
        color: 'var(--text-primary)',
        fontSize: '13px',
        userSelect: 'none'
      }}
    >
      <div style={{ width: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        {icon}
      </div>
      <span ref={textRef} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontStyle: isMesh ? 'italic' : 'normal' }}>
        {node.name}
      </span>
    </div>
    {laserPos && (
      <LaserFlyout pos={laserPos} color="var(--text-primary)" background="var(--bg-secondary)" icon={icon} name={node.name} isMesh={isMesh} />
    )}
    </>
  );
};

export const ExplorerPanel = () => {
  const visibleSystems = useStore(state => state.visibleSystems);
  const hiddenNodeIds = useStore(state => state.hiddenNodeIds);
  const setHiddenNodeIds = useStore(state => state.setHiddenNodeIds);
  const expandedNodeIds = useStore(state => state.expandedNodeIds);
  const setExpandedNodeIds = useStore(state => state.setExpandedNodeIds);
  const hoveredNodeId = useStore(state => state.hoveredNodeId);

  const hiddenSet = useMemo(() => new Set(hiddenNodeIds), [hiddenNodeIds]);
  const selectedNodeId = useStore(state => state.selectedNodeId);
  const editChunkMode = useStore(state => state.editChunkMode);
  const chunkMode = useStore(state => state.chunkMode);
  const chunkVersion = useStore(state => state.chunkVersion);
  const hideUnavailable = useStore(state => state.hideUnavailable);

  const activeExtensions = useActiveExtensions();
  const activeTreeId = useExplorerStore(state => state.activeTreeId);
  const setActiveTreeId = useExplorerStore(state => state.setActiveTreeId);
  const expandedByTree = useExplorerStore(state => state.expandedByTree);
  const setTreeExpandedIds = useExplorerStore(state => state.setTreeExpandedIds);
  const loadedTrees = useExplorerStore(state => state.loadedTrees);
  const loadingTrees = useExplorerStore(state => state.loadingTrees);
  const treeErrors = useExplorerStore(state => state.treeErrors);
  const loadedChildren = useExplorerStore(state => state.loadedChildren);

  const contributedTrees = useMemo(() => {
    const list: ExtensionTree[] = [];
    for (const ext of activeExtensions) {
      if (ext.explorerTrees) list.push(...ext.explorerTrees);
    }
    return list.sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.label.localeCompare(b.label));
  }, [activeExtensions]);

  const activeContributedTree = useMemo(
    () => contributedTrees.find(t => t.id === activeTreeId) ?? null,
    [contributedTrees, activeTreeId]
  );
  const effectiveTreeId = activeContributedTree ? activeContributedTree.id : ANATOMY_TREE_ID;
  const isAnatomyTree = effectiveTreeId === ANATOMY_TREE_ID;
  const isContributedLoading = !isAnatomyTree && Boolean(loadingTrees[effectiveTreeId]);
  const contributedError = !isAnatomyTree ? treeErrors[effectiveTreeId] : undefined;

  useEffect(() => {
    if (activeContributedTree?.load) {
      useExplorerStore.getState().loadTree(activeContributedTree);
    }
  }, [activeContributedTree]);

  const contributedRootItems = useMemo(() => {
    if (!activeContributedTree) return EmptyPath as unknown as ExtensionTreeItem[];
    return loadedTrees[activeContributedTree.id] ?? activeContributedTree.items ?? [];
  }, [activeContributedTree, loadedTrees]);

  const getContributedChildren = (rawNode: unknown): ExtensionTreeItem[] | undefined => {
    const item = rawNode as ExtensionTreeItem;
    return loadedChildren[`${effectiveTreeId}:${item.id}`] ?? item.children;
  };

  const customExpandedIds = expandedByTree[effectiveTreeId] ?? EmptyPath;

  // Every open row, in order; only the ones on screen get mounted
  const rows = useMemo(() => {
    if (isAnatomyTree) {
      const systems = hierarchyData.children.filter((sys: any) =>
        visibleSystems[sys.id] !== undefined ? visibleSystems[sys.id] : sys.name.toLowerCase().includes('nervous'));
      const hideDetail = !editChunkMode && chunkMode === 'core' && hideUnavailable;
      const skip = hideDetail ? (n: any) => cachedChunkStatus(n, chunkVersion) === 'detail' : () => false;
      return flattenTree(systems, asSet(expandedNodeIds), skip);
    }
    return flattenTree(
      contributedRootItems,
      asSet(customExpandedIds),
      () => false,
      (rawNode) => {
        const item = rawNode as ExtensionTreeItem;
        return loadedChildren[`${effectiveTreeId}:${item.id}`] ?? item.children;
      }
    );
  }, [
    isAnatomyTree,
    visibleSystems,
    expandedNodeIds,
    editChunkMode,
    chunkMode,
    hideUnavailable,
    chunkVersion,
    contributedRootItems,
    customExpandedIds,
    loadedChildren,
    effectiveTreeId
  ]);
  const rowIndex = useMemo(() => new Map(rows.map(r => [r.node.id, r.index])), [rows]);

  const isAnyExpanded = isAnatomyTree ? expandedNodeIds.length > 0 : customExpandedIds.length > 0;

  // We consider "All Visible" if hiddenNodeIds is entirely empty (ignoring systems that aren't even loaded)
  const isAllVisible = hiddenNodeIds.length === 0;

  const handleToggleAll = () => {
    // Show All / Hide All supersede any solo
    clearSolo();
    if (isAllVisible) {
      // Hide all currently LOADED systems
      const allIds = new Set<string>();
      const gather = (n: any) => { allIds.add(n.id); n.children?.forEach(gather); };
      
      hierarchyData.children.filter((sys: any) => {
        return visibleSystems[sys.id] !== undefined 
          ? visibleSystems[sys.id] 
          : sys.name.toLowerCase().includes('nervous');
      }).forEach(gather);
      
      setHiddenNodeIds(Array.from(allIds));
    } else {
      // Unhide everything
      setHiddenNodeIds([]);
    }
  };

  // Primary function: collapse all. When everything is collapsed, reveal the hierarchy
  // by opening every node that has at least one child branch (leaf-only groups stay closed)
  const handleToggleExpandAll = () => {
    if (!isAnatomyTree) {
      if (isAnyExpanded) {
        setTreeExpandedIds(effectiveTreeId, []);
        return;
      }
      const ids: string[] = [];
      const gather = (item: ExtensionTreeItem) => {
        const children = loadedChildren[`${effectiveTreeId}:${item.id}`] ?? item.children ?? [];
        if (children.length > 0) ids.push(item.id);
        children.forEach(gather);
      };
      contributedRootItems.forEach(gather);
      setTreeExpandedIds(effectiveTreeId, ids);
      return;
    }

    if (isAnyExpanded) {
      setExpandedNodeIds([]);
      return;
    }
    const ids: string[] = [];
    const gather = (n: any) => {
      const children = n.children || [];
      if (children.some((c: any) => c.children && c.children.length > 0)) ids.push(n.id);
      children.forEach(gather);
    };
    hierarchyData.children.forEach(gather);
    setExpandedNodeIds(ids);
  };

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [scrollPos, setScrollPos] = useState<{ treeId: string; top: number }>({ treeId: effectiveTreeId, top: 0 });
  const scrollTop = scrollPos.treeId === effectiveTreeId ? scrollPos.top : 0;
  const [viewportHeight, setViewportHeight] = useState(0);

  useEffect(() => {
    if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0;
  }, [effectiveTreeId]);

  useLayoutEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    setViewportHeight(container.clientHeight);
    const observer = new ResizeObserver(() => setViewportHeight(container.clientHeight));
    observer.observe(container);
    return () => observer.disconnect();
  }, [isContributedLoading, contributedError]);

  // Collapsing can shrink the list below the scroll position; the browser clamps scrollTop, mirror that
  const contentHeight = PAD_TOP + rows.length * ROW_H + PAD_BOTTOM;
  const top = Math.max(0, Math.min(scrollTop, contentHeight - viewportHeight));
  const first = Math.max(0, Math.floor((top - PAD_TOP) / ROW_H) - OVERSCAN);
  const last = Math.min(rows.length, Math.ceil((top + viewportHeight - PAD_TOP) / ROW_H) + OVERSCAN);
  const stuck = useMemo(() => stuckFolders(rows, top), [rows, top]);

  // Guides for every open folder whose children overlap the mounted window
  const guides = useMemo(() => {
    const folders = new Set<FlatRow>();
    if (first < last) {
      for (let r: FlatRow | undefined = rows[first]; r; r = r.parent >= 0 ? rows[r.parent] : undefined) {
        if (r.isOpenFolder) folders.add(r);
      }
      for (let i = first; i < last; i++) if (rows[i].isOpenFolder) folders.add(rows[i]);
    }
    return [...folders];
  }, [rows, first, last]);

  // Scroll the selection into view (below the folders that will stick above it), once per selection
  const scrolledForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isAnatomyTree) return;
    if (!selectedNodeId) { scrolledForRef.current = null; return; }
    if (scrolledForRef.current === selectedNodeId) return;
    const index = rowIndex.get(selectedNodeId);
    const container = scrollContainerRef.current;
    if (index === undefined || !container) return;
    scrolledForRef.current = selectedNodeId;
    // A folder pinned at the top is already in view
    if (stuckFolders(rows, container.scrollTop).some(p => p.row.index === index)) return;
    const y = rowTop(index);
    const minTop = y - rows[index].level * ROW_H;
    const maxTop = y + ROW_H - container.clientHeight;
    if (container.scrollTop > minTop) container.scrollTo({ top: minTop, behavior: 'smooth' });
    else if (container.scrollTop < maxTop) container.scrollTo({ top: maxTop, behavior: 'smooth' });
  }, [isAnatomyTree, selectedNodeId, rowIndex, rows]);

  const isDraggingRef = useRef(false);
  const startYRef = useRef(0);
  const startScrollTopRef = useRef(0);
  const hasDraggedRef = useRef(false);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('.vis-toggle-btn, .tree-guide-line, [data-no-drag]')) return;

    isDraggingRef.current = true;
    hasDraggedRef.current = false;
    startYRef.current = e.clientY;
    if (scrollContainerRef.current) {
      startScrollTopRef.current = scrollContainerRef.current.scrollTop;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current || !scrollContainerRef.current) return;
    const deltaY = e.clientY - startYRef.current;
    if (!hasDraggedRef.current && Math.abs(deltaY) > 3) {
      hasDraggedRef.current = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch (err) {}
      scrollContainerRef.current.style.cursor = 'grabbing';
      scrollContainerRef.current.style.userSelect = 'none';
    }

    if (hasDraggedRef.current) {
      scrollContainerRef.current.scrollTop = startScrollTopRef.current - deltaY;
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    if (scrollContainerRef.current) {
      scrollContainerRef.current.style.cursor = '';
      scrollContainerRef.current.style.userSelect = '';
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch (err) {}
  };

  // --- 3D hover peek ---------------------------------------------------------
  // When a structure is hovered outside the Explorer (3D), show where it lives:
  // - anchor = the deepest node on its path that has a row in the tree
  //   (the structure itself, or the nearest folder if it sits inside a closed one)
  // - inside a closed folder: highlight the anchor row and its parent rows
  // - anchor scrolled out of view (or under sticky headers): pin its full path
  //   to that edge; the bottom stack is mirrored
  const isPointerInsideRef = useRef(false);
  const [hoverStack, setHoverStack] = useState<{ side: 'top' | 'bottom', rows: { node: any, level: number }[] } | null>(null);

  const clearHoverPeek = () => {
    setHoverStack(null);
    if (useExplorerStore.getState().hoverTrailIds.length > 0) {
      useExplorerStore.setState({ hoverTrailIds: [] });
    }
  };

  useLayoutEffect(() => {
    const container = scrollContainerRef.current;
    const node = isAnatomyTree && hoveredNodeId ? resolveNode(hoveredNodeId) : null;
    if (!container || !node || isPointerInsideRef.current) {
      clearHoverPeek();
      return;
    }

    const chain = [...findAncestors(node), node];
    let anchorIndex = -1;
    for (let i = chain.length - 1; i >= 0; i--) {
      if (rowIndex.has(chain[i].id)) { anchorIndex = i; break; }
    }
    if (anchorIndex < 0) {
      clearHoverPeek();
      return;
    }

    const shownChain = chain.slice(0, anchorIndex + 1);
    const isInsideClosedFolder = anchorIndex < chain.length - 1;
    useExplorerStore.setState({ hoverTrailIds: isInsideClosedFolder ? shownChain.map(n => n.id) : [] });

    // Where is a row relative to what the user can see? null = visible.
    // Outside the viewport, or covered by the stuck folders, counts as hidden.
    const scroll = container.scrollTop;
    const height = container.clientHeight;
    const pinned = stuckFolders(rows, scroll);
    const pinnedIds = new Set(pinned.map(p => p.row.node.id));
    const coveredTo = pinned.reduce((m, p) => Math.max(m, p.y - scroll + ROW_H), 0);
    const hiddenSide = (id: string): 'top' | 'bottom' | null => {
      if (pinnedIds.has(id)) return null;
      const index = rowIndex.get(id);
      if (index === undefined) return 'top';
      const centerY = rowTop(index) - scroll + ROW_H / 2;
      if (centerY < coveredTo) return 'top';
      if (centerY > height) return 'bottom';
      return null;
    };

    const side = hiddenSide(shownChain[anchorIndex].id);
    if (!side) {
      setHoverStack(null);
      return;
    }

    // Top stack keeps the full path (it draws over the sticky folders).
    // Bottom stack only repeats folders the user can't currently see.
    const stackRows = shownChain
      .map((n, level) => ({ node: n, level }))
      .filter(({ node: n }, i) => side === 'top' || i === shownChain.length - 1 || hiddenSide(n.id) !== null);

    setHoverStack({ side, rows: stackRows });
  }, [hoveredNodeId, rows, rowIndex, hiddenNodeIds, isAnatomyTree]);

  const handleClickCapture = (e: React.MouseEvent) => {
    if (hasDraggedRef.current) {
      e.stopPropagation();
      e.preventDefault();
      hasDraggedRef.current = false;
    }
  };

  return (
    <div
      style={{ height: '100%', display: 'flex', flexDirection: 'column' }}
      onPointerEnter={() => { isPointerInsideRef.current = true; clearHoverPeek(); }}
      onPointerLeave={() => { isPointerInsideRef.current = false; }}
    >
      <div style={{ padding: '6px 8px', backgroundColor: 'var(--bg-header)', borderBottom: '1px solid var(--ui-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div
          style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', userSelect: 'none' }}
          onClick={handleToggleExpandAll}
          title={isAnyExpanded ? "Collapse all" : "Expand hierarchy"}
        >
          <RegionIcon 
            size={14} 
            isExpanded={isAnyExpanded}
            color={isAnyExpanded ? 'var(--tree-icon-open)' : 'var(--tree-icon)'}
          />
          <h3 style={{ margin: 0, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--text-primary)' }}>
            Explorer
          </h3>
        </div>
        {isAnatomyTree && (
          <div style={{ display: 'flex', gap: '8px' }}>
            <div 
              onClick={handleToggleAll} 
              style={{ cursor: 'pointer', padding: '2px', opacity: 0.8 }}
              title={isAllVisible ? "Hide All" : "Show All"}
            >
              {isAllVisible ? <ViewIcon size={14} color="var(--text-primary)" /> : <ViewOffIcon size={14} color="var(--text-secondary)" />}
            </div>
          </div>
        )}
      </div>

      {contributedTrees.length > 0 && (
        <div style={{ padding: '4px 8px', backgroundColor: 'var(--bg-header)', borderBottom: '1px solid var(--ui-border)' }}>
          <div className="ctl ctl-select-wrap" style={{ width: '100%' }}>
            <select
              aria-label="Explorer tree"
              className="ctl-select"
              value={effectiveTreeId}
              onChange={(e) => setActiveTreeId(e.target.value)}
              style={{ width: '100%', height: '24px', fontSize: '12px' }}
            >
              <option value={ANATOMY_TREE_ID}>Human Anatomy</option>
              {contributedTrees.map(tree => (
                <option key={tree.id} value={tree.id}>{tree.label}</option>
              ))}
            </select>
            <ChevronDown size={13} className="ctl-select-chevron" aria-hidden="true" />
          </div>
        </div>
      )}

      <div style={{ flex: 1, minHeight: 0, position: 'relative', display: 'flex', flexDirection: 'column' }}>
      {isContributedLoading ? (
        <div style={{ padding: '12px', fontSize: '12px', color: 'var(--text-secondary)' }}>
          Loading contents…
        </div>
      ) : contributedError ? (
        <div style={{ padding: '12px', fontSize: '12px', color: 'var(--text-danger)' }}>
          {contributedError}
        </div>
      ) : (
      <div 
        ref={scrollContainerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClickCapture={handleClickCapture}
        onScroll={(e) => setScrollPos({ treeId: effectiveTreeId, top: e.currentTarget.scrollTop })}
        style={{ flex: 1, overflowY: 'overlay' as any, overflowX: 'hidden', padding: 0 }}
      >
        <HiddenSetContext.Provider value={hiddenSet}>
          {/* Stuck folder copies: a zero-height sticky layer, so they stay put while the list scrolls */}
          <div style={{ position: 'sticky', top: 0, height: 0, zIndex: 15 }}>
            {stuck.map(({ row, y }) => (
              isAnatomyTree ? (
                <TreeRow key={row.node.id} node={row.node} level={row.level} path={row.path} top={y - top} stuck />
              ) : (
                <ContributedTreeRow
                  key={row.node.id}
                  treeId={effectiveTreeId}
                  item={row.node as ExtensionTreeItem}
                  resolvedChildren={getContributedChildren(row.node)}
                  level={row.level}
                  top={y - top}
                  stuck
                />
              )
            ))}
          </div>
          <div style={{ position: 'relative', height: `${contentHeight}px` }}>
            {guides.map(r => {
              const item = r.node as ExtensionTreeItem;
              const customHoverId = item.entityIds?.[0] ?? (item.key ? (getEntityIdsByStructure(item.key)[0] ?? null) : null);
              return (
                <GuideSegment
                  key={r.node.id}
                  node={r.node}
                  label={isAnatomyTree ? undefined : item.label}
                  hoverId={isAnatomyTree ? undefined : customHoverId}
                  onCollapse={isAnatomyTree ? undefined : () => useExplorerStore.getState().toggleTreeNodeExpansion(effectiveTreeId, r.node.id)}
                  top={rowTop(r.index + 1)}
                  height={(r.end - r.index - 1) * ROW_H}
                  left={r.level * INDENT}
                />
              );
            })}
            {rows.slice(first, last).map(r => (
              isAnatomyTree ? (
                <TreeRow key={r.node.id} node={r.node} level={r.level} path={r.path} top={rowTop(r.index)} />
              ) : (
                <ContributedTreeRow
                  key={r.node.id}
                  treeId={effectiveTreeId}
                  item={r.node as ExtensionTreeItem}
                  resolvedChildren={getContributedChildren(r.node)}
                  level={r.level}
                  top={rowTop(r.index)}
                />
              )
            ))}
          </div>
        </HiddenSetContext.Provider>
      </div>
      )}

      {/* 3D hover peek: drawn above the sticky folders; display only */}
      {isAnatomyTree && hoverStack && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            [hoverStack.side]: 0,
            zIndex: 20,
            pointerEvents: 'none',
            display: 'flex',
            flexDirection: hoverStack.side === 'top' ? 'column' : 'column-reverse',
            [hoverStack.side === 'top' ? 'borderBottom' : 'borderTop']: '1px solid var(--tree-guide-hover)'
          }}
        >
          {hoverStack.rows.map(({ node: n, level }, i) => (
            <HoverStackRow
              key={n.id}
              node={n}
              level={level}
              isAnchor={i === hoverStack.rows.length - 1}
              stackKey={`${hoverStack.side}:${hoverStack.rows.map(r => r.node.id).join('|')}`}
            />
          ))}
        </div>
      )}
      </div>
    </div>
  );
};
