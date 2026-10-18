import { ControlGroup, Toggle } from '../controls'
import { useModuleStore } from '../../store/moduleStore'

/** Turns registered modules on and off. Modules can't describe this themselves: it is about them. */
export function ModulesSettings() {
  const registeredModules = useModuleStore(s => s.registeredModules)
  const activeModules = useModuleStore(s => s.activeModules)
  const toggleModule = useModuleStore(s => s.toggleModule)

  return (
    <ControlGroup>
      {Object.values(registeredModules).map(module => (
        <Toggle
          key={module.id}
          label={module.name || module.label || module.id}
          description={module.description}
          icon={module.icon}
          value={!!activeModules[module.id]}
          onChange={() => toggleModule(module.id)}
        />
      ))}
    </ControlGroup>
  )
}
