import { useDataPipelineStore } from './store';

export function DataPipelineBottomPanel() {
  const { decimationTarget, setDecimationTarget } = useDataPipelineStore();
  
  return (
    <div style={{ padding: '15px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <h3 style={{ margin: 0 }}>Decimation & Export Settings</h3>
      
      <div style={{ display: 'flex', alignItems: 'center', gap: '15px', marginTop: '10px' }}>
        <label style={{ fontSize: '12px', color: '#888' }}>Target Ratio:</label>
        <input 
          type="range" 
          min="0.1" 
          max="1.0" 
          step="0.05"
          value={decimationTarget} 
          onChange={(e) => setDecimationTarget(parseFloat(e.target.value))}
          style={{ flex: 1, maxWidth: '300px' }}
        />
        <span style={{ fontSize: '14px', fontWeight: 'bold' }}>{Math.round(decimationTarget * 100)}%</span>
      </div>
      
      <div style={{ fontSize: '11px', color: '#666', marginTop: '5px' }}>
        (Note: Actual decimation is performed offline. This panel previews the settings you intend to apply during the pipeline step.)
      </div>
    </div>
  );
}
