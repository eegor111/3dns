import { useDataPipelineStore } from './store';
import { BookOpen } from 'lucide-react';

export function InspectorOverridePanel() {
  const { selectedNode, previewManifest, renderManifest, previewActive, setPreviewActive } = useDataPipelineStore();
  const isPreview = selectedNode && previewManifest ? previewManifest[selectedNode.name] : false;
  const isRendered = selectedNode && renderManifest ? renderManifest[selectedNode.name] : false;

  let statusColor = '#f44336';
  let statusText = 'Unprocessed';
  if (isRendered) {
    statusColor = '#4CAF50';
    statusText = 'Production Ready';
  } else if (isPreview) {
    statusColor = '#ffeb3b';
    statusText = 'Preview Available';
  }

  return (
    <div style={{ padding: '15px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '15px' }}>
        <BookOpen size={18} />
        <h3 style={{ margin: 0 }}>Inspector</h3>
      </div>
      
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
            
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '5px', alignItems: 'center' }}>
              <span style={{ color: '#888' }}>Status:</span>
              <span style={{ color: statusColor, fontWeight: 'bold' }}>
                {statusText}
              </span>
            </div>
            
            {/* Preview Toggle Button */}
            {(isPreview || isRendered) && selectedNode.type === 'mesh' && (
              <div style={{ marginTop: '15px' }}>
                <button
                  onClick={() => setPreviewActive(!previewActive)}
                  style={{
                    width: '100%',
                    padding: '8px',
                    backgroundColor: previewActive ? '#f44336' : '#094771',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    fontWeight: 'bold',
                    fontSize: '12px'
                  }}
                >
                  {previewActive ? 'Exit Preview Mode' : 'Enter Preview Mode'}
                </button>
              </div>
            )}
          </div>
          
          {selectedNode.type === 'mesh' && isPreview && !isRendered && (
             <div style={{ marginTop: '5px', padding: '10px', backgroundColor: '#2a2d3e', borderLeft: '3px solid #ffeb3b', borderRadius: '4px' }}>
               <span style={{ fontSize: '11px', color: '#aaa', display: 'block', marginBottom: '4px' }}>Preview Ready</span>
               <div style={{ color: '#fff', fontSize: '12px' }}>
                 This raw model has been exported to the preview folder. You can now use the Controls tab to queue it for a final Production Render.
               </div>
             </div>
          )}

          {selectedNode.type === 'mesh' && isRendered && (
             <div style={{ marginTop: '5px', padding: '10px', backgroundColor: '#2a2d3e', borderLeft: '3px solid #4CAF50', borderRadius: '4px' }}>
               <span style={{ fontSize: '11px', color: '#aaa', display: 'block', marginBottom: '4px' }}>Production Ready</span>
               <div style={{ color: '#fff', fontSize: '12px' }}>
                 This model has been processed and is ready for use in the final app.
               </div>
             </div>
          )}
        </div>
      )}
    </div>
  );
}
