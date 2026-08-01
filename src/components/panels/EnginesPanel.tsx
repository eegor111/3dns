import { useEngineStore } from '../../store/engineStore'

export function EnginesPanel() {
  const { registeredEngines, activeEngines, toggleEngine } = useEngineStore()
  
  return (
    <div style={{ padding: '15px' }}>
      <h3>Engine Manager</h3>
      <p style={{ fontSize: '12px', color: '#888', marginBottom: '15px' }}>
        Toggle engines to enable or disable their specific UI panels and 3D features. Disabling unused engines can improve performance.
      </p>
      
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        
        {Object.values(registeredEngines).map(engine => {
          const Icon = engine.icon;
          const isActive = activeEngines[engine.id];
          return (
            <div
              key={engine.id}
              style={{
                padding: '10px',
                backgroundColor: '#252526',
                border: '1px solid #333',
                borderRadius: '4px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px'
              }}
            >
              <Icon size={18} style={{ marginTop: '2px', color: isActive ? '#4CAF50' : '#888' }} />
              <div style={{ flex: 1 }}>
                <strong style={{ color: isActive ? '#fff' : '#aaa' }}>{engine.name}</strong>
                <div style={{ fontSize: '11px', color: '#888', marginTop: '4px' }}>{engine.description}</div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>
                <input 
                  type="checkbox" 
                  checked={!!isActive} 
                  onChange={() => toggleEngine(engine.id)} 
                  style={{ cursor: 'pointer' }}
                />
              </label>
            </div>
          )
        })}
      </div>
    </div>
  )
}
