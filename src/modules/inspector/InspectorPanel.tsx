import React, { useMemo } from 'react';
import { useStore } from '../../store/useStore';
import { hierarchyData } from '../../store/entityRegistry';

// Helper to find node and its ancestral path recursively
const findNodeAndPath = (node: any, id: string, path: any[] = []): { node: any, path: any[] } | null => {
  if (node.id === id) return { node, path };
  if (node.children) {
    for (const child of node.children) {
      // Skip duplicate wrapper folders in the path
      const nextPath = (child.children?.length === 1 && child.children[0].name === child.name)
        ? path
        : [...path, node];
      const found = findNodeAndPath(child, id, nextPath);
      if (found) return found;
    }
  }
  return null;
};

export const InspectorPanel = () => {
  const selectedNodeId = useStore(state => state.selectedNodeId);
  const { setSelectedNodeId, setTargetBounds } = useStore();

  const selectionInfo = useMemo(() => {
    if (!selectedNodeId) return null;
    return findNodeAndPath(hierarchyData, selectedNodeId);
  }, [selectedNodeId]);

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '10px 15px', borderBottom: '1px solid #333' }}>
        <h3 style={{ margin: 0, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '1px', color: '#888' }}>
          Inspector
        </h3>
      </div>
      <div style={{ padding: '15px', overflowY: 'auto', flex: 1 }}>
        {!selectionInfo ? (
          <p style={{ fontSize: '13px', color: '#888' }}>Select a structure in the Explorer or 3D view to see its details.</p>
        ) : (
          <div>
            {/* Breadcrumb Hierarchy */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '15px', fontSize: '12px', color: '#888' }}>
              {selectionInfo.path.map((ancestor, i) => {
                if (i === 0) return null; // Skip "Human Anatomy" root for cleaner UI
                return (
                  <React.Fragment key={ancestor.id}>
                    <span
                      style={{ cursor: 'pointer', color: '#4EC9B0' }}
                      onClick={() => {
                        setSelectedNodeId(ancestor.id);
                        if (ancestor.center) {
                          setTargetBounds({ center: ancestor.center, radius: ancestor.radius || 0.1 });
                        }
                      }}
                      onMouseEnter={(e) => e.currentTarget.style.textDecoration = 'underline'}
                      onMouseLeave={(e) => e.currentTarget.style.textDecoration = 'none'}
                    >
                      {ancestor.name}
                    </span>
                    <span style={{ color: '#555' }}>/</span>
                  </React.Fragment>
                );
              })}
            </div>

            <h2 style={{ margin: '0 0 15px 0', fontSize: '18px', color: '#fff' }}>
              {selectionInfo.node.name}
            </h2>

            <div style={{ backgroundColor: '#252526', padding: '10px', borderRadius: '6px', marginBottom: '15px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '5px' }}>
                <span style={{ color: '#888', fontSize: '12px' }}>Type</span>
                <span style={{ color: '#ccc', fontSize: '12px', textTransform: 'capitalize' }}>{selectionInfo.node.type}</span>
              </div>
              {selectionInfo.node.type === 'mesh' && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '5px' }}>
                    <span style={{ color: '#888', fontSize: '12px' }}>Raw Polygons</span>
                    <span style={{ color: '#ccc', fontSize: '12px' }}>{selectionInfo.node.poly_count?.toLocaleString()}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#888', fontSize: '12px' }}>Raw Vertices</span>
                    <span style={{ color: '#ccc', fontSize: '12px' }}>{selectionInfo.node.vert_count?.toLocaleString()}</span>
                  </div>
                </>
              )}
            </div>

            <div style={{ borderTop: '1px solid #333', paddingTop: '15px' }}>
              <h4 style={{ margin: '0 0 10px 0', color: '#ccc', fontSize: '13px' }}>Anatomy Article</h4>
              <p style={{ fontSize: '13px', color: '#888', lineHeight: '1.5' }}>
                Wiki database content for <strong>{selectionInfo.node.name}</strong> will be dynamically injected here in the future.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
