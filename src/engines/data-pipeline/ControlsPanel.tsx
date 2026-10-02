import { useDataPipelineStore } from './store';
import type { BlendNode } from './store';
import { FileUp, Trash2, SlidersHorizontal, Settings2, FolderPlus } from 'lucide-react';
import { useState } from 'react';

// Helper to extract all meshes from a collection node
const getAllMeshes = (node: BlendNode): string[] => {
  if (node.type === 'mesh') return [node.name];
  let meshes: string[] = [];
  if (node.children) {
    node.children.forEach(child => {
      meshes = meshes.concat(getAllMeshes(child));
    });
  }
  return meshes;
};

export function ControlsPanel() {
  const { 
    selectedNode, previewManifest, 
    previewQueue, addToPreviewQueue, addManyToPreviewQueue, removeFromPreviewQueue,
    renderQueue, addToRenderQueue, addManyToRenderQueue, removeFromRenderQueue
  } = useDataPipelineStore();

  const [localRatio, setLocalRatio] = useState(0.5);

  const isPreview = selectedNode && previewManifest ? previewManifest[selectedNode.name] : false;
  const isPreviewQueued = selectedNode ? (previewQueue || []).includes(selectedNode.name) : false;
  const isRenderQueued = selectedNode ? (renderQueue || []).some(r => r.name === selectedNode.name) : false;

  const handleQueueCollection = () => {
    if (!selectedNode) return;
    const meshNames = getAllMeshes(selectedNode);
    addManyToPreviewQueue(meshNames);
  };

  const handleQueueCollectionForRender = () => {
    if (!selectedNode) return;
    const meshNames = getAllMeshes(selectedNode);
    addManyToRenderQueue(meshNames.map(name => ({ name, ratio: localRatio })));
  };

  const handleSaveQueues = async () => {
    try {
      const res = await fetch('/api/save-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ previewQueue, renderQueue })
      });
      if (res.ok) alert('Queues saved to disk successfully!');
      else alert('Failed to save queues.');
    } catch (e) {
      alert('Error saving queues: ' + e);
    }
  };

  return (
    <div style={{ padding: '15px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '15px', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <SlidersHorizontal size={18} />
          <h3 style={{ margin: 0 }}>Controls</h3>
        </div>
        <button 
          onClick={handleSaveQueues}
          disabled={previewQueue.length === 0 && renderQueue.length === 0}
          style={{
            padding: '5px 10px',
            backgroundColor: (previewQueue.length > 0 || renderQueue.length > 0) ? '#094771' : '#444',
            color: 'white',
            border: 'none',
            borderRadius: '4px',
            cursor: (previewQueue.length > 0 || renderQueue.length > 0) ? 'pointer' : 'not-allowed',
            fontSize: '12px'
          }}
        >
          Save Queues to Disk
        </button>
      </div>
      
      {!selectedNode ? (
        <p style={{ fontSize: '12px', color: '#888' }}>Select a node in the Blender Explorer to see controls.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
          
          <div style={{ padding: '10px', backgroundColor: '#252526', border: '1px solid #333', borderRadius: '4px' }}>
            <div style={{ fontSize: '12px', color: '#aaa', marginBottom: '10px' }}>
              Target: <strong style={{ color: '#fff' }}>{selectedNode.name}</strong>
            </div>
            
            {selectedNode.type === 'mesh' ? (
              <>
                {!isPreview ? (
                  // Preview Request Button
                  <button 
                    onClick={() => isPreviewQueued ? removeFromPreviewQueue(selectedNode.name) : addToPreviewQueue(selectedNode.name)}
                    style={{ 
                      width: '100%',
                      padding: '10px', 
                      backgroundColor: isPreviewQueued ? '#5c1b1b' : '#094771', 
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
                    {isPreviewQueued ? (
                      <><Trash2 size={16} /> Cancel Preview Request</>
                    ) : (
                      <><FileUp size={16} /> Queue for Preview</>
                    )}
                  </button>
                ) : (
                  // Render Request Controls (Decimation Slider + Render Button)
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                    
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                      <label style={{ fontSize: '12px', color: '#aaa', display: 'flex', justifyContent: 'space-between' }}>
                        <span>Decimation Target</span>
                        <span style={{ fontWeight: 'bold', color: '#fff' }}>{Math.round(localRatio * 100)}%</span>
                      </label>
                      <input 
                        type="range" 
                        min="0.05" 
                        max="1.0" 
                        step="0.05"
                        value={localRatio} 
                        onChange={(e) => setLocalRatio(parseFloat(e.target.value))}
                        style={{ width: '100%' }}
                      />
                    </div>

                    <button 
                      onClick={() => isRenderQueued ? removeFromRenderQueue(selectedNode.name) : addToRenderQueue(selectedNode.name, localRatio)}
                      style={{ 
                        width: '100%',
                        padding: '10px', 
                        backgroundColor: isRenderQueued ? '#5c1b1b' : '#2e7d32', 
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
                      {isRenderQueued ? (
                        <><Trash2 size={16} /> Remove from Production Render</>
                      ) : (
                        <><Settings2 size={16} /> Queue for Production Render</>
                      )}
                    </button>
                  </div>
                )}
              </>
            ) : (
              (() => {
                const allMeshes = getAllMeshes(selectedNode);
                const isFullyPreviewed = allMeshes.every(m => previewManifest && previewManifest[m]);
                
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <p style={{ fontSize: '11px', color: '#888', margin: 0 }}>
                      This is a Collection with {allMeshes.length} child meshes.
                    </p>
                    
                    {!isFullyPreviewed ? (
                      <button 
                        onClick={handleQueueCollection}
                        style={{ 
                          width: '100%',
                          padding: '10px', 
                          backgroundColor: '#094771', 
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
                        <FolderPlus size={16} /> Queue All Missing Meshes for Preview
                      </button>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                        <label style={{ fontSize: '12px', color: '#aaa', display: 'flex', justifyContent: 'space-between' }}>
                          <span>Batch Decimation Target</span>
                          <span style={{ fontWeight: 'bold', color: '#fff' }}>{Math.round(localRatio * 100)}%</span>
                        </label>
                        <input 
                          type="range" 
                          min="0.05" 
                          max="1.0" 
                          step="0.05"
                          value={localRatio} 
                          onChange={(e) => setLocalRatio(parseFloat(e.target.value))}
                          style={{ width: '100%', marginBottom: '10px' }}
                        />
                        <button 
                          onClick={handleQueueCollectionForRender}
                          style={{ 
                            width: '100%',
                            padding: '10px', 
                            backgroundColor: '#2e7d32', 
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
                          <Settings2 size={16} /> Queue All for Production Render
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()
            )}
          </div>
          
        </div>
      )}
    </div>
  );
}
