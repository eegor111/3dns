import { useDataPipelineStore } from './store';
import { Download, Trash2 } from 'lucide-react';
import { useState } from 'react';

export function DataPipelineBottomPanel() {
  const { 
    previewQueue, removeFromPreviewQueue, clearPreviewQueue,
    renderQueue, removeFromRenderQueue, clearRenderQueue
  } = useDataPipelineStore();
  
  const [activeTab, setActiveTab] = useState<'preview'|'render'>('preview');

  const handleDownloadPreview = () => {
    if (previewQueue.length === 0) return;
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify({ objects: previewQueue }, null, 2));
    const a = document.createElement('a');
    a.href = dataStr;
    a.download = "preview_request.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleDownloadRender = () => {
    if (renderQueue.length === 0) return;
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify({ objects: renderQueue }, null, 2));
    const a = document.createElement('a');
    a.href = dataStr;
    a.download = "render_request.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div style={{ padding: '15px', display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ display: 'flex', borderBottom: '1px solid #333', marginBottom: '10px' }}>
        <button 
          onClick={() => setActiveTab('preview')}
          style={{ 
            padding: '8px 16px', background: activeTab === 'preview' ? '#094771' : 'transparent', 
            color: '#fff', border: 'none', borderTopLeftRadius: '4px', borderTopRightRadius: '4px', cursor: 'pointer'
          }}
        >
          Preview Queue ({previewQueue.length})
        </button>
        <button 
          onClick={() => setActiveTab('render')}
          style={{ 
            padding: '8px 16px', background: activeTab === 'render' ? '#2e7d32' : 'transparent', 
            color: '#fff', border: 'none', borderTopLeftRadius: '4px', borderTopRightRadius: '4px', cursor: 'pointer'
          }}
        >
          Production Render Queue ({renderQueue.length})
        </button>
      </div>
      
      {activeTab === 'preview' ? (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginBottom: '10px' }}>
            <button onClick={clearPreviewQueue} disabled={previewQueue.length === 0} style={{ padding: '6px 12px', backgroundColor: previewQueue.length > 0 ? '#5c1b1b' : '#333', color: 'white', border: 'none', borderRadius: '4px', cursor: previewQueue.length > 0 ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
              <Trash2 size={14} /> Clear
            </button>
            <button onClick={handleDownloadPreview} disabled={previewQueue.length === 0} style={{ padding: '6px 12px', backgroundColor: previewQueue.length > 0 ? '#4CAF50' : '#333', color: 'white', border: 'none', borderRadius: '4px', cursor: previewQueue.length > 0 ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 'bold' }}>
              <Download size={14} /> Download preview_request.json
            </button>
          </div>
          
          <div style={{ flex: 1, overflowY: 'auto', backgroundColor: '#1e1e1e', border: '1px solid #333', padding: '10px', borderRadius: '4px' }}>
            {previewQueue.length === 0 ? (
              <p style={{ fontSize: '12px', color: '#888', margin: 0 }}>Preview queue is empty.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: '20px', color: '#ccc', fontSize: '13px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {previewQueue.map(nodeName => (
                  <li key={nodeName} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #333', paddingBottom: '4px' }}>
                    <span>{nodeName}</span>
                    <button onClick={() => removeFromPreviewQueue(nodeName)} style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer' }}><Trash2 size={12} /></button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div style={{ fontSize: '11px', color: '#666', marginTop: '10px' }}>
            Save the JSON file into <code>public/data/</code> directly, then run <code>npm run preview</code>.
          </div>
        </div>
      ) : (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginBottom: '10px' }}>
            <button onClick={clearRenderQueue} disabled={renderQueue.length === 0} style={{ padding: '6px 12px', backgroundColor: renderQueue.length > 0 ? '#5c1b1b' : '#333', color: 'white', border: 'none', borderRadius: '4px', cursor: renderQueue.length > 0 ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
              <Trash2 size={14} /> Clear
            </button>
            <button onClick={handleDownloadRender} disabled={renderQueue.length === 0} style={{ padding: '6px 12px', backgroundColor: renderQueue.length > 0 ? '#4CAF50' : '#333', color: 'white', border: 'none', borderRadius: '4px', cursor: renderQueue.length > 0 ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 'bold' }}>
              <Download size={14} /> Download render_request.json
            </button>
          </div>
          
          <div style={{ flex: 1, overflowY: 'auto', backgroundColor: '#1e1e1e', border: '1px solid #333', padding: '10px', borderRadius: '4px' }}>
            {renderQueue.length === 0 ? (
              <p style={{ fontSize: '12px', color: '#888', margin: 0 }}>Production render queue is empty.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: '20px', color: '#ccc', fontSize: '13px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {renderQueue.map(item => (
                  <li key={item.name} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #333', paddingBottom: '4px' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      {item.name} <span style={{ fontSize: '10px', backgroundColor: '#333', padding: '2px 6px', borderRadius: '10px' }}>{(item.ratio * 100).toFixed(0)}%</span>
                    </span>
                    <button onClick={() => removeFromRenderQueue(item.name)} style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer' }}><Trash2 size={12} /></button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div style={{ fontSize: '11px', color: '#666', marginTop: '10px' }}>
            Save the JSON file into <code>public/data/</code> directly, then run <code>npm run render</code>.
          </div>
        </div>
      )}
    </div>
  );
}
