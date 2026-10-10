import React, { useState, useEffect } from 'react';
import { useStore } from '../../store/useStore';
import { hierarchyData } from '../../store/entityRegistry';
import { ChevronRight, ChevronDown, Eye, EyeOff, ChevronsUp } from 'lucide-react';
import { MeshIcon } from '../../components/icons/MeshIcon';

const TreeNode = ({ node, level = 0, path = [], collapseTrigger = 0, expandTrigger = 0 }: { node: any, level?: number, path?: string[], collapseTrigger?: number, expandTrigger?: number }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const { selectedNodeId, selectedNodePath, setSelectedNodeId, setTargetBounds, hiddenNodeIds, toggleNodeVisibility, setHiddenNodeIds } = useStore();

  const [initialCollapseTrigger] = useState(collapseTrigger);
  const [initialExpandTrigger] = useState(expandTrigger);

  useEffect(() => {
    if (collapseTrigger > initialCollapseTrigger) {
      setIsExpanded(false);
    }
  }, [collapseTrigger, initialCollapseTrigger]);

  useEffect(() => {
    if (expandTrigger > initialExpandTrigger) {
      setIsExpanded(true);
    }
  }, [expandTrigger, initialExpandTrigger]);

  const isSelected = selectedNodeId === node.id;
  const isSelectedAncestor = selectedNodePath.includes(node.id);
  const isMesh = node.type === 'mesh';
  const hasChildren = node.children && node.children.length > 0;
  
  // Since hiddenNodeIds is now an array for persistence, we use .includes()
  const isHidden = hiddenNodeIds.includes(node.id);
  
  const currentPath = [...path, node.id];

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    
    // Always select the clicked node
    setSelectedNodeId(node.id);
    if (node.center) {
      setTargetBounds({ center: node.center, radius: node.radius || 0.1 });
    }
    
    // Toggle expansion if it has children
    if (hasChildren) {
      setIsExpanded(!isExpanded);
    }
  };

  const handleToggleVis = (e: React.MouseEvent) => {
    e.stopPropagation();
    
    // Gather this node and all its descendants
    const idsToToggle = new Set<string>();
    const gather = (n: any) => { idsToToggle.add(n.id); n.children?.forEach(gather); };
    gather(node);

    // If currently hidden, unhide this node and ALL its children.
    // If currently visible, hide this node and ALL its children.
    const newHidden = new Set(hiddenNodeIds);
    if (isHidden) {
      idsToToggle.forEach(id => newHidden.delete(id));
    } else {
      idsToToggle.forEach(id => newHidden.add(id));
    }
    
    setHiddenNodeIds(Array.from(newHidden));
  };

  const handleSoloVis = (e: React.MouseEvent) => {
    e.preventDefault(); // Prevent standard right-click context menu
    e.stopPropagation();
    
    // Solo logic: Hide everything in the entire anatomy registry, EXCEPT this node's branch and descendants
    const allIds = new Set<string>();
    const gather = (n: any) => { allIds.add(n.id); n.children?.forEach(gather); };
    hierarchyData.children.forEach(gather);
    
    // Keep this node's ancestors visible so the tree doesn't collapse
    const idsToKeep = new Set<string>(currentPath);
    // Keep this node's descendants visible so we can actually see the models
    const keepDescendants = (n: any) => { idsToKeep.add(n.id); n.children?.forEach(keepDescendants); };
    keepDescendants(node);
    
    // Hide everything that isn't in our keep list
    const newHidden = new Set([...allIds].filter(id => !idsToKeep.has(id)));
    setHiddenNodeIds(Array.from(newHidden));
  };

  // Infer chunk from meshes (folders no longer have their own chunk property)
  const [isCore, setIsCore] = useState(() => {
    if (node.type === 'mesh') return node.chunk !== 'detail';
    
    let hasDetail = false;
    const gather = (n: any) => {
      if (n.type === 'mesh' && n.chunk === 'detail') hasDetail = true;
      n.children?.forEach(gather);
    };
    gather(node);
    
    // If it has ANY detail meshes, the parent node is considered part of the detail structure (red).
    return !hasDetail;
  });

  const handleToggleCore = async (e: React.MouseEvent) => {
    e.stopPropagation();
    
    const newChunk = isCore ? 'detail' : 'core';
    
    // Recursively apply to this node and all descendant meshes
    const applyToAll = (n: any) => {
      if (n.type === 'mesh') n.chunk = newChunk;
      n.children?.forEach(applyToAll);
    };
    applyToAll(node);
    
    setIsCore(newChunk === 'core');

    // Find the root system this node belongs to
    const rootSystem = hierarchyData.children.find((s: any) => s.id === currentPath[0]);

    if (rootSystem && rootSystem._filename) {
      // Create a clean copy to save (remove _filename before saving)
      const dataToSave = JSON.parse(JSON.stringify(rootSystem));
      delete dataToSave._filename;

      try {
        await fetch('/api/save-anatomy-json', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: rootSystem._filename, data: dataToSave })
        });
        console.log(`Saved ${node.name} as ${newChunk} chunk to ${rootSystem._filename}`);
      } catch (err) {
        console.error("Failed to save chunk modification:", err);
      }
    }
  };

  return (
    <div style={{ marginLeft: `${level > 0 ? 12 : 0}px` }}>
      <div 
        onClick={handleClick}
        onContextMenu={handleSoloVis}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '4px',
          padding: '0 4px',
          height: '26px',
          cursor: 'pointer',
          position: (hasChildren && isExpanded) ? 'sticky' : 'static',
          top: (hasChildren && isExpanded) ? `${level * 26}px` : 'auto',
          zIndex: (hasChildren && isExpanded) ? 10 - level : 1,
          backgroundColor: (hasChildren && isExpanded) ? 'var(--bg-secondary)' : 'transparent',
          backgroundImage: isSelected ? 'linear-gradient(var(--bg-hover), var(--bg-hover))' : 'none',
          color: isSelected ? 'var(--accent-active)' : (isHidden ? 'var(--text-secondary)' : 'var(--text-primary)'),
          borderRadius: '3px',
          userSelect: 'none',
          fontSize: '13px',
          boxShadow: (hasChildren && isExpanded) ? '0 1px 2px rgba(0,0,0,0.2)' : 'none'
        }}
        onMouseEnter={(e) => {
          if (!isSelected) e.currentTarget.style.backgroundImage = 'linear-gradient(var(--bg-hover), var(--bg-hover))';
        }}
        onMouseLeave={(e) => {
          if (!isSelected) e.currentTarget.style.backgroundImage = 'none';
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', overflow: 'hidden' }}>
          {hasChildren ? (
            isExpanded 
              ? <ChevronDown size={14} color={isSelected || isSelectedAncestor ? 'var(--accent-active)' : (isHidden ? 'var(--text-secondary)' : 'var(--accent-alert)')} /> 
              : <ChevronRight size={14} color={isSelected || isSelectedAncestor ? 'var(--accent-active)' : (isHidden ? 'var(--text-secondary)' : 'var(--text-interactive)')} />
          ) : (
            <span style={{ width: 14 }} /> 
          )}
          
          {isMesh && !hasChildren && (
            <MeshIcon 
              size={14} 
              color={isSelected || isSelectedAncestor ? 'var(--accent-active)' : (isHidden ? 'var(--text-secondary)' : 'var(--text-interactive)')} 
              style={{ opacity: 0.8, flexShrink: 0 }} 
            />
          )}
          
          <span style={{ 
            whiteSpace: 'nowrap', 
            overflow: 'hidden', 
            textOverflow: 'ellipsis',
            fontStyle: isMesh ? 'italic' : 'normal'
          }}>
            {node.name}
          </span>
        </div>
        
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <div 
            onClick={handleToggleCore}
            style={{ padding: '0 4px', cursor: 'pointer', opacity: isSelected ? 1 : 0.6 }}
            title="Toggle Core/Detail Chunk"
          >
            <MeshIcon size={14} color={isCore ? "var(--accent-success)" : "var(--accent-danger)"} />
          </div>
          <div 
            onClick={handleToggleVis}
            style={{ padding: '0 4px', cursor: 'pointer', opacity: isSelected ? 1 : 0.6 }}
            title="Left-click to Toggle, Right-click to Solo"
          >
            {isHidden ? <EyeOff size={14} color="var(--text-secondary)" /> : <Eye size={14} color="var(--text-primary)" />}
          </div>
        </div>
      </div>

      {isExpanded && node.children && (
        <div>
          {node.children.map((child: any) => (
            <TreeNode key={child.id} node={child} level={level + 1} path={currentPath} collapseTrigger={collapseTrigger} expandTrigger={expandTrigger} />
          ))}
        </div>
      )}
    </div>
  );
};

export const ExplorerPanel = () => {
  const visibleSystems = useStore(state => state.visibleSystems);
  const hiddenNodeIds = useStore(state => state.hiddenNodeIds);
  const setHiddenNodeIds = useStore(state => state.setHiddenNodeIds);
  const [collapseTrigger, setCollapseTrigger] = useState(0);

  const [expandTrigger, setExpandTrigger] = useState(0);
  const [isAllExpanded, setIsAllExpanded] = useState(false);

  // We consider "All Visible" if hiddenNodeIds is entirely empty (ignoring systems that aren't even loaded)
  const isAllVisible = hiddenNodeIds.length === 0;

  const handleToggleAll = () => {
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

  const handleToggleExpandAll = () => {
    if (isAllExpanded) {
      setCollapseTrigger(prev => prev + 1);
      setIsAllExpanded(false);
    } else {
      setExpandTrigger(prev => prev + 1);
      setIsAllExpanded(true);
    }
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '10px 15px', borderBottom: '1px solid var(--ui-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', userSelect: 'none' }} onClick={handleToggleExpandAll}>
          {isAllExpanded 
            ? <ChevronDown size={14} color="var(--accent-alert)" /> 
            : <ChevronRight size={14} color="var(--text-interactive)" />
          }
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
            {isAllVisible ? <Eye size={14} color="var(--text-primary)" /> : <EyeOff size={14} color="var(--text-secondary)" />}
          </div>
        </div>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '0 10px' }}>
        <div style={{ paddingTop: '10px', paddingBottom: '10px' }}>
          {hierarchyData.children.filter((sys: any) => {
            return visibleSystems[sys.id] !== undefined 
              ? visibleSystems[sys.id] 
              : sys.name.toLowerCase().includes('nervous');
          }).map((child: any) => {
            return <TreeNode key={child.id} node={child} collapseTrigger={collapseTrigger} expandTrigger={expandTrigger} />;
          })}
        </div>
      </div>
    </div>
  );
};
