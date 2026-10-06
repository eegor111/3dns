import React, { useState } from 'react';
import { useStore } from '../../store/useStore';
import { hierarchyData } from '../../store/entityRegistry';
import { ChevronRight, ChevronDown, Box, Folder, Eye, EyeOff } from 'lucide-react';

const TreeNode = ({ node, level = 0, path = [] }: { node: any, level?: number, path?: string[] }) => {
  const [isExpanded, setIsExpanded] = useState(level < 1);
  const { selectedNodeId, setSelectedNodeId, setTargetBounds, hiddenNodeIds, toggleNodeVisibility, setHiddenNodeIds } = useStore();

  const isSelected = selectedNodeId === node.id;
  const isMesh = node.type === 'mesh';
  const hasChildren = node.children && node.children.length > 0;
  
  // Since hiddenNodeIds is now an array for persistence, we use .includes()
  const isHidden = hiddenNodeIds.includes(node.id);
  
  const currentPath = [...path, node.id];

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    
    // If it's a mesh, we want to select it. But if it ALSO has children, we want to expand it!
    if (isMesh) {
      setSelectedNodeId(node.id);
      if (node.center) {
        setTargetBounds({ center: node.center, radius: node.radius || 0.1 });
      }
    }
    
    // Always toggle expansion if it has children, even if it's a mesh!
    if (hasChildren || !isMesh) {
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
          padding: '4px',
          cursor: 'pointer',
          backgroundColor: isSelected ? '#094771' : 'transparent',
          color: isSelected ? '#fff' : (isHidden ? '#555' : '#ccc'),
          borderRadius: '3px',
          userSelect: 'none',
          fontSize: '13px'
        }}
        onMouseEnter={(e) => {
          if (!isSelected) e.currentTarget.style.backgroundColor = '#2a2d2e';
        }}
        onMouseLeave={(e) => {
          if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent';
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', overflow: 'hidden' }}>
          {hasChildren ? (
            isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />
          ) : (
            <span style={{ width: 14 }} /> 
          )}
          
          {isMesh ? <Box size={14} color={isHidden ? '#555' : '#4EC9B0'} /> : <Folder size={14} color={isHidden ? '#555' : '#DCDCAA'} />}
          
          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {node.name}
          </span>
        </div>
        
        <div 
          onClick={handleToggleVis}
          style={{ padding: '0 4px', cursor: 'pointer', opacity: isSelected ? 1 : 0.6 }}
          title="Left-click to Toggle, Right-click to Solo"
        >
          {isHidden ? <EyeOff size={14} color="#888" /> : <Eye size={14} color="#ccc" />}
        </div>
      </div>

      {isExpanded && node.children && (
        <div>
          {node.children.map((child: any) => (
            <TreeNode key={child.id} node={child} level={level + 1} path={currentPath} />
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

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '10px 15px', borderBottom: '1px solid #333', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '1px', color: '#888' }}>
          Explorer
        </h3>
        <div 
          onClick={handleToggleAll} 
          style={{ cursor: 'pointer', padding: '2px', opacity: 0.8 }}
          title={isAllVisible ? "Hide All" : "Show All"}
        >
          {isAllVisible ? <Eye size={14} color="#ccc" /> : <EyeOff size={14} color="#888" />}
        </div>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '10px' }}>
        {hierarchyData.children.filter((sys: any) => {
          return visibleSystems[sys.id] !== undefined 
            ? visibleSystems[sys.id] 
            : sys.name.toLowerCase().includes('nervous');
        }).map((child: any) => {
          // Fix duplicate wrapper folders (e.g. Collection named X with a .g folder also named X)
          const actualNode = (child.children?.length === 1 && child.children[0].name === child.name)
            ? child.children[0]
            : child;
            
          return <TreeNode key={actualNode.id} node={actualNode} />;
        })}
      </div>
    </div>
  );
};
