import React, { useEffect, useState } from 'react';
import { useDataPipelineStore } from './store';
import type { BlendNode } from './store';
import { Folder, Box, CheckCircle2, Circle } from 'lucide-react';

// Helper to recursively evaluate folder/file status
const annotateTree = (node: BlendNode, preview: any, render: any): BlendNode & { status: 'red' | 'yellow' | 'green' } => {
  const annotatedNode: any = { ...node };
  if (node.type === 'mesh') {
    annotatedNode.status = render && render[node.name] ? 'green' : preview && preview[node.name] ? 'yellow' : 'red';
  } else {
    annotatedNode.children = (node.children || []).map(c => annotateTree(c, preview, render));
    if (annotatedNode.children.length === 0) {
      annotatedNode.status = 'green';
    } else if (annotatedNode.children.some((c: any) => c.status === 'red')) {
      annotatedNode.status = 'red';
    } else if (annotatedNode.children.some((c: any) => c.status === 'yellow')) {
      annotatedNode.status = 'yellow';
    } else {
      annotatedNode.status = 'green';
    }
  }
  return annotatedNode;
};

// Recursive Tree Node Component
const TreeNode = ({ node, depth = 0 }: { node: BlendNode & { status?: 'red' | 'yellow' | 'green' }; depth?: number }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const { selectedNode, setSelectedNode } = useDataPipelineStore();

  const isSelected = selectedNode?.id === node.id;
  const statusColor = node.status === 'green' ? '#4CAF50' : node.status === 'yellow' ? '#ffeb3b' : '#f44336';

  const toggleExpand = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsExpanded(!isExpanded);
  };

  const handleSelect = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedNode(node);
    if (node.children && node.children.length > 0) {
      setIsExpanded(!isExpanded);
    }
  };

  return (
    <div style={{ marginLeft: `${depth * 10}px`, marginTop: '2px' }}>
      <div 
        onClick={handleSelect}
        style={{ 
          display: 'flex', 
          alignItems: 'center', 
          gap: '6px', 
          padding: '4px',
          backgroundColor: isSelected ? '#094771' : 'transparent',
          cursor: 'pointer',
          borderRadius: '3px'
        }}
      >
        {node.children && node.children.length > 0 ? (
          <div onClick={toggleExpand} style={{ cursor: 'pointer', width: '12px' }}>
            <span style={{ fontSize: '10px' }}>{isExpanded ? '▼' : '▶'}</span>
          </div>
        ) : (
          <div style={{ width: '12px' }} /> // Spacer
        )}
        
        {node.type === 'collection' ? (
          <Folder size={14} color="#cca700" />
        ) : (
          <Box size={14} color="#888" />
        )}
        
        <span style={{ fontSize: '12px', flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {node.name}
        </span>
        
        {/* Subtle Status Dot */}
        <div style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: statusColor, opacity: 0.6 }} />
      </div>

      {isExpanded && node.children && (
        <div>
          {node.children.map(child => (
            <TreeNode key={child.id} node={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
};

export function BlendExplorerPanel() {
  const { 
    hierarchyData, setHierarchyData, 
    previewManifest, setPreviewManifest, 
    renderManifest, setRenderManifest, 
    selectedNode, setSelectedNode 
  } = useDataPipelineStore();
  const [loading, setLoading] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [hierarchyRes, previewRes, renderRes] = await Promise.all([
        fetch('/engine-data/data/blend_hierarchy.json').catch(() => null),
        fetch('/engine-data/data/preview_manifest.json').catch(() => null),
        fetch('/engine-data/data/render_manifest.json').catch(() => null)
      ]);
      
      if (hierarchyRes && hierarchyRes.ok && hierarchyRes.headers.get('content-type')?.includes('application/json')) {
        const data = await hierarchyRes.json();
        setHierarchyData(data);
      }
      
      if (previewRes && previewRes.ok && previewRes.headers.get('content-type')?.includes('application/json')) {
        const manifest = await previewRes.json();
        setPreviewManifest(manifest);
      }

      if (renderRes && renderRes.ok && renderRes.headers.get('content-type')?.includes('application/json')) {
        const manifest = await renderRes.json();
        setRenderManifest(manifest);
      }
    } catch (e) {
      console.error("Failed to load pipeline data", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [setHierarchyData, setPreviewManifest, setRenderManifest]);

  const annotatedHierarchy = React.useMemo(() => {
    if (!hierarchyData) return null;
    return annotateTree(hierarchyData, previewManifest, renderManifest);
  }, [hierarchyData, previewManifest, renderManifest]);

  return (
    <div style={{ padding: '10px', height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3>Blender Explorer</h3>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button onClick={fetchData} style={{ background: 'none', border: '1px solid #444', color: '#ccc', borderRadius: '4px', padding: '2px 8px', fontSize: '12px', cursor: 'pointer' }}>
            ↻ Refresh
          </button>
        </div>
      </div>
      <p style={{ fontSize: '12px', color: '#888', marginBottom: '10px' }}>
        Status: <span style={{ color: '#f44336' }}>Red (Raw)</span> → <span style={{ color: '#ffeb3b' }}>Yellow (Preview)</span> → <span style={{ color: '#4CAF50' }}>Green (Rendered)</span>
      </p>
      
      <div style={{ flex: 1, overflowY: 'auto', backgroundColor: '#1e1e1e', border: '1px solid #333', padding: '5px' }}>
        {loading ? (
          <p style={{ fontSize: '12px', color: '#888', padding: '10px' }}>Loading data...</p>
        ) : annotatedHierarchy ? (
          <TreeNode node={annotatedHierarchy} />
        ) : (
          <p style={{ fontSize: '12px', color: '#888', padding: '10px' }}>
            No data found. Please run 'npm run inspect'.
          </p>
        )}
      </div>
    </div>
  );
}
