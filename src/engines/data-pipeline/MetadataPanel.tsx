import { useDataPipelineStore } from './store';

export function MetadataPanel() {
  const { metadata } = useDataPipelineStore();

  return (
    <div style={{ padding: '15px' }}>
      <h3>Model Inspector</h3>
      
      {!metadata ? (
        <p style={{ fontSize: '12px', color: '#888' }}>Load a model to view its metadata.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '5px', borderBottom: '1px solid #333' }}>
            <span style={{ color: '#888' }}>Meshes:</span>
            <span style={{ fontWeight: 'bold' }}>{metadata.meshCount}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '5px', borderBottom: '1px solid #333' }}>
            <span style={{ color: '#888' }}>Vertices:</span>
            <span style={{ fontWeight: 'bold' }}>{metadata.vertexCount.toLocaleString()}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '5px', borderBottom: '1px solid #333' }}>
            <span style={{ color: '#888' }}>Materials:</span>
            <span style={{ fontWeight: 'bold' }}>{metadata.materials.length}</span>
          </div>
          
          <div style={{ marginTop: '10px' }}>
            <span style={{ color: '#888', display: 'block', marginBottom: '8px' }}>Material Names:</span>
            <ul style={{ margin: 0, paddingLeft: '20px', color: '#ccc', fontSize: '12px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {metadata.materials.map((mat, i) => (
                <li key={i}>{mat}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
