import { useDataPipelineStore } from './store';
import { FileUp, Trash2 } from 'lucide-react';

export function MetadataPanel() {
  const { selectedNode, exportQueue, addToQueue, removeFromQueue, manifestData } = useDataPipelineStore();

  const isQueued = selectedNode ? exportQueue.includes(selectedNode.name) : false;
  const isExported = selectedNode ? manifestData[selectedNode.name] : false;

  return (
    <div style={{ padding: '15px' }}>
      <h3>Node Details</h3>
      
      {!selectedNode ? (
        <p style={{ fontSize: '12px', color: '#888' }}>Select a node in the Blender Explorer to view details.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', fontSize: '13px' }}>
          
          <div style={{ padding: '10px', backgroundColor: '#252526', border: '1px solid #333', borderRadius: '4px' }}>
            <div style={{ fontWeight: 'bold', marginBottom: '8px', color: '#fff' }}>{selectedNode.name}</div>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '5px', borderBottom: '1px solid #333', marginBottom: '5px' }}>
              <span style={{ color: '#888' }}>Type:</span>
              <span style={{ color: '#ccc' }}>{selectedNode.type}</span>
            </div>
            
            {selectedNode.type === 'mesh' && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '5px', borderBottom: '1px solid #333', marginBottom: '5px' }}>
                  <span style={{ color: '#888' }}>Vertices:</span>
                  <span style={{ color: '#ccc' }}>{selectedNode.vert_count?.toLocaleString()}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '5px', borderBottom: '1px solid #333', marginBottom: '5px' }}>
                  <span style={{ color: '#888' }}>Polygons:</span>
                  <span style={{ color: '#ccc' }}>{selectedNode.poly_count?.toLocaleString()}</span>
                </div>
              </>
            )}
            
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '5px' }}>
              <span style={{ color: '#888' }}>Status:</span>
              <span style={{ color: isExported ? '#4CAF50' : '#ff9800', fontWeight: 'bold' }}>
                {isExported ? 'Preview Available' : 'Needs Export'}
              </span>
            </div>
          </div>

          {selectedNode.type === 'mesh' && (
            <button 
              onClick={() => isQueued ? removeFromQueue(selectedNode.name) : addToQueue(selectedNode.name)}
              style={{ 
                padding: '10px', 
                backgroundColor: isQueued ? '#5c1b1b' : '#094771', 
                color: 'white', 
                border: 'none', 
                borderRadius: '4px', 
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                fontWeight: 'bold'
              }}
            >
              {isQueued ? (
                <><Trash2 size={16} /> Remove from Export Queue</>
              ) : (
                <><FileUp size={16} /> Add to Export Queue</>
              )}
            </button>
          )}
          
          {selectedNode.type === 'mesh' && isExported && (
             <div style={{ marginTop: '10px', padding: '10px', backgroundColor: '#2a2d3e', borderLeft: '3px solid #4CAF50', borderRadius: '4px' }}>
               <span style={{ fontSize: '11px', color: '#aaa', display: 'block', marginBottom: '4px' }}>Preview Ready</span>
               <div style={{ color: '#fff', fontSize: '12px' }}>
                 This model has been exported to the preview folder. It should be visible in the 3D viewer.
               </div>
             </div>
          )}

        </div>
      )}
    </div>
  );
}
