import React, { useRef } from 'react';
import { useDataPipelineStore } from './store';

export function FileUploaderPanel() {
  const { setFileUrl, setMetadata, fileUrl } = useDataPipelineStore();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const url = URL.createObjectURL(file);
      setFileUrl(url);
      setMetadata(null); // Reset metadata until scene parses it
    }
  };

  return (
    <div style={{ padding: '15px' }}>
      <h3>Data Pipeline</h3>
      <p style={{ fontSize: '12px', color: '#888', marginBottom: '15px' }}>
        Load a local .glb or .gltf model to inspect and preview it before shipping.
      </p>
      
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <button 
          onClick={() => fileInputRef.current?.click()}
          style={{ padding: '8px', backgroundColor: '#094771', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
        >
          {fileUrl ? 'Load Another Model' : 'Select Local Model'}
        </button>
        <input 
          type="file" 
          accept=".glb,.gltf" 
          ref={fileInputRef} 
          onChange={handleFileChange} 
          style={{ display: 'none' }} 
        />
        
        {fileUrl && (
          <div style={{ marginTop: '20px', padding: '10px', backgroundColor: '#2a2d3e', borderLeft: '3px solid #4CAF50', borderRadius: '4px' }}>
            <span style={{ fontSize: '11px', color: '#aaa', display: 'block', marginBottom: '4px' }}>Status:</span>
            <div style={{ color: '#fff', fontSize: '13px' }}>Model Loaded into Viewer</div>
          </div>
        )}
      </div>
    </div>
  );
}
