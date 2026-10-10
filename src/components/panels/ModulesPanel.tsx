import { useModuleStore } from '../../store/moduleStore'

export function ModulesPanel() {
  const { registeredModules, activeModules, toggleModule } = useModuleStore()
  
  return (
    <div style={{ padding: '15px' }}>
      <h3 style={{ color: 'var(--text-primary)' }}>Module Manager</h3>
      <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '15px' }}>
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
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid var(--ui-border)',
                borderRadius: '4px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px'
              }}
            >
              <Icon size={18} style={{ marginTop: '2px', color: isActive ? 'var(--accent-active)' : 'var(--text-secondary)' }} />
              <div style={{ flex: 1 }}>
                <strong style={{ color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{module.name}</strong>
                <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '4px' }}>{module.description}</div>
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
