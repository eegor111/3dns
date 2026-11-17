import { ControlGroup, Toggle } from '../controls'
import { useExtensionStore } from '../../store/extensionStore'

/** Turns registered extensions on and off. Extensions can't describe this themselves: it is about them. */
export function ExtensionsSettings() {
  const registeredExtensions = useExtensionStore(s => s.registeredExtensions)
  const activeExtensions = useExtensionStore(s => s.activeExtensions)
  const toggleExtension = useExtensionStore(s => s.toggleExtension)

  return (
    <ControlGroup>
      {Object.values(registeredExtensions).map(extension => (
        <Toggle
          key={extension.id}
          label={extension.name || extension.label || extension.id}
          description={extension.description}
          icon={extension.icon}
          value={!!activeExtensions[extension.id]}
          onChange={() => toggleExtension(extension.id)}
        />
      ))}
    </ControlGroup>
  )
}
