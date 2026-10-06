import { useModuleStore } from '../../store/moduleStore'

export function ModulesPanel() {
  const { registeredModules, activeModules, toggleModule } = useModuleStore()
  
  return (
    <div style={{ padding: '15px' }}>
      <h3>Module Manager</h3>
      <p style={{ fontSize: '12px', color: '#888', marginBottom: '15px' }}>
        Toggle modules to enable or disable their specific UI panels and 3D features. Disabling unused modules can improve performance.
      </p>
      
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        
        {Object.values(registeredModules).map(module => {
          const Icon = module.icon;
          const isActive = activeModules[module.id];
          return (
            <div
              key={module.id}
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
                <strong style={{ color: isActive ? '#fff' : '#aaa' }}>{module.name}</strong>
                <div style={{ fontSize: '11px', color: '#888', marginTop: '4px' }}>{module.description}</div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>
                <input 
                  type="checkbox" 
                  checked={!!isActive} 
                  onChange={() => toggleModule(module.id)} 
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
