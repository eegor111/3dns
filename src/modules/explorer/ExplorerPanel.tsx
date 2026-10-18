import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useContext, createContext } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../../store/useStore';
import { hierarchyData } from '../../store/entityRegistry';
import { useLayoutStore } from '../../store/layoutStore';
import { AssemblyIcon } from '../../components/icons/AssemblyIcon';
import { RegionIcon } from '../../components/icons/RegionIcon';
import { ViewIcon, ViewOffIcon } from '../../components/icons/ViewIcon';
import { getChunkStatus, computeIsHidden, toggleEntityVisibility, toggleSolo, selectEntity, clearSolo, resolveNode, findAncestors } from './explorerActions';
import { useExplorerStore } from './explorerStore';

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

const TreeNode = React.memo(({ node, level = 0, path = EmptyPath }: { node: any, level?: number, path?: string[] }) => {
  // Granular boolean/primitive selectors prevent non-affected TreeNodes from re-rendering on hover/selection
  const isSelected = useStore(state => state.selectedNodeId === node.id);
  const isSelectedAncestor = useStore(state => state.selectedNodePath.includes(node.id));
  const isExpanded = useStore(state => state.expandedNodeIds.includes(node.id));
  const isGlobalHovered = useStore(state => state.hoveredNodeId === node.id);
  const isTrailHovered = useExplorerStore(state => state.hoverTrailIds.includes(node.id));
  const editChunkMode = useStore(state => state.editChunkMode);
  const chunkVersion = useStore(state => state.chunkVersion);
  const chunkMode = useStore(state => state.chunkMode);
  const hideUnavailable = useStore(state => state.hideUnavailable);

  const toggleNodeExpansion = useStore(state => state.toggleNodeExpansion);
  const bumpChunkVersion = useStore(state => state.bumpChunkVersion);
  const setHoveredNodeId = useStore(state => state.setHoveredNodeId);
  const setPreviewNodeId = useStore(state => state.setPreviewNodeId);

  const hiddenSet = useContext(HiddenSetContext);

  const isMesh = node.type === 'mesh';
  const hasChildren = node.children && node.children.length > 0;
  
  const currentPath = useMemo(() => [...path, node.id], [path, node.id]);

  const isHidden = useMemo(
    () => computeIsHidden(node, path, hiddenSet, chunkMode),
    [node, path, hiddenSet, chunkMode]
  );

  const textRef = useRef<HTMLSpanElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const [isRowHovered, setIsRowHovered] = useState(false);
  const isHovered = isRowHovered || isGlobalHovered;
  const [isLaserActive, setIsLaserActive] = useState(false);
  const [laserPos, setLaserPos] = useState<{ top: number; left: number; height: number } | null>(null);

  useEffect(() => {
    if (isSelected && rowRef.current) {
      rowRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [isSelected]);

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
  const chunkStatus = useMemo(() => getChunkStatus(node), [node, chunkVersion]);
  const isUnloaded = chunkMode === 'core' && chunkStatus === 'detail';

  if (!editChunkMode && chunkMode === 'core' && hideUnavailable && isUnloaded) {
    return null;
  }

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

    if (rootSystem && rootSystem._filename) {
      // Create a clean copy to save (remove _filename before saving)
      const dataToSave = JSON.parse(JSON.stringify(rootSystem));
      delete dataToSave._filename;

      try {
        // The endpoint only exists on the Vite dev server (vite.config.ts); fetch does not
        // throw on HTTP errors, so the status must be checked explicitly
        const response = await fetch('/api/save-anatomy-json', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: rootSystem._filename, data: dataToSave })
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        console.log(`Saved ${node.name} as ${newChunk} chunk to ${rootSystem._filename}`);
      } catch (err) {
        previousChunks.forEach((chunk, meshNode) => { meshNode.chunk = chunk; });
        bumpChunkVersion();
        console.error(`Failed to save chunk modification to ${rootSystem._filename}; reverted in memory:`, err);
      }
    }
  };

  return (
    <div style={{ marginLeft: `${level > 0 ? 12 : 0}px` }}>
      <div 
        ref={rowRef}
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
          height: '26px',
          cursor: 'pointer',
          position: (hasChildren && isExpanded) ? 'sticky' : 'static',
          top: (hasChildren && isExpanded) ? `${level * 26}px` : 'auto',
          zIndex: (hasChildren && isExpanded) ? 10 - level : 1,
          backgroundColor: (hasChildren && isExpanded) ? 'var(--bg-secondary)' : 'transparent',
          backgroundImage: (isSelected || isHovered || isTrailHovered) ? 'linear-gradient(var(--bg-hover), var(--bg-hover))' : 'none',
          color: getNodeColor(),
          borderRadius: '3px',
          userSelect: 'none',
          fontSize: '13px',
          boxShadow: (hasChildren && isExpanded) ? '0 1px 2px var(--ui-shadow)' : 'none',
          opacity: isUnloaded ? 0.35 : 1
        }}
        onMouseEnter={(e) => {
          setIsRowHovered(true);
          setHoveredNodeId(node.id);
          setPreviewNodeId(node.id);
          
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
          setHoveredNodeId(null);
          setPreviewNodeId(null);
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
          background={(hasChildren && isExpanded) ? 'var(--bg-secondary)' : 'var(--bg-module)'}
          name={node.name}
          isMesh={isMesh}
          icon={hasChildren ? (
            <RegionIcon size={14} isExpanded={isExpanded} color={isSelected || isSelectedAncestor ? 'var(--accent-selection)' : (isHidden ? 'var(--text-secondary)' : (isExpanded ? 'var(--tree-icon-open)' : 'var(--tree-icon)'))} />
          ) : isMesh ? (
            <AssemblyIcon size={14} color={isSelected || isSelectedAncestor ? 'var(--accent-selection)' : (isHidden ? 'var(--text-secondary)' : 'var(--tree-icon-leaf)')} />
          ) : null}
        />
      )}

      {isExpanded && node.children && (
        <div 
          className="tree-children-container" 
          style={{ 
            position: 'relative',
            backgroundColor: isGlobalHovered ? 'color-mix(in srgb, var(--tree-guide-hover) 4%, transparent)' : undefined
          }}
        >
          <div
            className="tree-guide-line"
            onClick={(e) => {
              e.stopPropagation();
              toggleNodeExpansion(node.id);
            }}
            onMouseEnter={(e) => {
              e.stopPropagation();
              setHoveredNodeId(node.id);
              setPreviewNodeId(node.id);
            }}
            onMouseLeave={(e) => {
              e.stopPropagation();
              setHoveredNodeId(null);
              setPreviewNodeId(null);
            }}
            title={`Click to collapse ${node.name}`}
          >
            <div 
              className="tree-guide-bar" 
              style={{
                backgroundColor: isGlobalHovered ? 'var(--tree-guide-hover)' : undefined,
                width: isGlobalHovered ? '2px' : undefined
              }}
            />
          </div>
          {node.children.map((child: any) => (
            <TreeNode 
              key={child.id} 
              node={child} 
              level={level + 1} 
              path={currentPath} 
            />
          ))}
        </div>
      )}
    </div>
  );
});

/**
 * Display-only row used by the 3D hover stack. Mirrors the sticky folder row look;
 * indentation matches the tree (12px per level, 22px icon slot).
 */
const HoverStackRow = ({ node, level, isAnchor, stackKey }: { node: any, level: number, isAnchor: boolean, stackKey: string }) => {
  const isExpanded = useStore(state => state.expandedNodeIds.includes(node.id));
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

  const isAnyExpanded = expandedNodeIds.length > 0;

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
    const node = hoveredNodeId ? resolveNode(hoveredNodeId) : null;
    if (!container || !node || isPointerInsideRef.current) {
      clearHoverPeek();
      return;
    }

    const chain = [...findAncestors(node), node];
    let anchorIndex = -1;
    let anchorRow: HTMLElement | null = null;
    for (let i = chain.length - 1; i >= 0; i--) {
      const row = container.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(chain[i].id)}"]`);
      if (row) {
        anchorIndex = i;
        anchorRow = row;
        break;
      }
    }
    if (!anchorRow) {
      clearHoverPeek();
      return;
    }

    const shownChain = chain.slice(0, anchorIndex + 1);
    const isInsideClosedFolder = anchorIndex < chain.length - 1;
    useExplorerStore.setState({ hoverTrailIds: isInsideClosedFolder ? shownChain.map(n => n.id) : [] });

    // Where is a row relative to what the user can see? null = visible.
    // Outside the viewport, or covered by sticky headers, counts as hidden.
    const viewport = container.getBoundingClientRect();
    const hiddenSide = (row: HTMLElement): 'top' | 'bottom' | null => {
      const rect = row.getBoundingClientRect();
      const centerY = rect.top + rect.height / 2;
      if (centerY < viewport.top) return 'top';
      if (centerY > viewport.bottom) return 'bottom';
      const probeX = Math.min(viewport.right - 2, Math.max(viewport.left + 2, rect.left + rect.width / 2));
      const hit = document.elementFromPoint(probeX, centerY);
      if (hit && row.contains(hit)) return null;
      return centerY < viewport.top + viewport.height / 2 ? 'top' : 'bottom';
    };

    const side = hiddenSide(anchorRow);
    if (!side) {
      setHoverStack(null);
      return;
    }

    // Top stack keeps the full path (it draws over the sticky folders).
    // Bottom stack only repeats folders the user can't currently see.
    const rows = shownChain
      .map((n, level) => ({ node: n, level }))
      .filter(({ node: n }, i) => {
        if (side === 'top' || i === shownChain.length - 1) return true;
        const row = container.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(n.id)}"]`);
        return !row || hiddenSide(row) !== null;
      });

    setHoverStack({ side, rows });
  }, [hoveredNodeId, expandedNodeIds, hiddenNodeIds, visibleSystems]);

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
        <div style={{ display: 'flex', gap: '8px' }}>
          <div 
            onClick={handleToggleAll} 
            style={{ cursor: 'pointer', padding: '2px', opacity: 0.8 }}
            title={isAllVisible ? "Hide All" : "Show All"}
          >
            {isAllVisible ? <ViewIcon size={14} color="var(--text-primary)" /> : <ViewOffIcon size={14} color="var(--text-secondary)" />}
          </div>
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 0, position: 'relative', display: 'flex', flexDirection: 'column' }}>
      <div 
        ref={scrollContainerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClickCapture={handleClickCapture}
        style={{ flex: 1, overflowY: 'overlay' as any, overflowX: 'hidden', padding: 0 }}
      >
        <div style={{ paddingTop: '2px', paddingBottom: '4px' }}>
          <HiddenSetContext.Provider value={hiddenSet}>
            {hierarchyData.children.filter((sys: any) => {
              return visibleSystems[sys.id] !== undefined 
                ? visibleSystems[sys.id] 
                : sys.name.toLowerCase().includes('nervous');
            }).map((child: any) => {
              return <TreeNode key={child.id} node={child} />;
            })}
          </HiddenSetContext.Provider>
        </div>
      </div>

      {/* 3D hover peek: drawn above the sticky folders; display only */}
      {hoverStack && (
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
