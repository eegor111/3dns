import { useMemo } from 'react'
import { ControlGroup, Toggle } from '../controls'
import { resolveRunning, useExtensionStore } from '../../store/extensionStore'

/** Turns registered extensions on and off. Extensions can't describe this themselves: it is about them. */
export function ExtensionsSettings() {
  const registeredExtensions = useExtensionStore(s => s.registeredExtensions)
  const activeExtensions = useExtensionStore(s => s.activeExtensions)
  const toggleExtension = useExtensionStore(s => s.toggleExtension)
  const running = useMemo(
    () => resolveRunning(registeredExtensions, activeExtensions),
    [registeredExtensions, activeExtensions]
  )
  const nameOf = (id: string) => registeredExtensions[id]?.name || registeredExtensions[id]?.label || id

  return (
    <ControlGroup>
      {Object.values(registeredExtensions).map(extension => {
        // Switched on, but held off because something it requires is off
        const missing = activeExtensions[extension.id] && !running.has(extension.id)
          ? (extension.requires ?? []).filter(dep => !running.has(dep)).map(nameOf)
          : []
        const description = missing.length
          ? [extension.description, `Off until ${missing.join(', ')} is on`].filter(Boolean).join(' · ')
          : extension.description
        return (
          <Toggle
            key={extension.id}
            label={extension.name || extension.label || extension.id}
            description={description}
            icon={extension.icon}
            value={!!activeExtensions[extension.id]}
            onChange={() => toggleExtension(extension.id)}
          />
        )
      })}
    </ControlGroup>
  )
}
