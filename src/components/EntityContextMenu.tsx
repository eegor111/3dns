import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLayoutStore } from '../store/layoutStore'
import { useActiveExtensions } from '../store/extensionStore'
import type { ExtensionCommand } from '../types/engine'
import { explorerCommands } from './explorer/commands'

/**
 * Core host for the 'entity-context-menu' command context.
 * Domain-agnostic: it only knows an entityId and renders whatever ExtensionCommands
 * the active extensions declare for this context.
 */
export const EntityContextMenu = () => {
  const menu = useLayoutStore(state => state.entityContextMenu)
  const closeMenu = useLayoutStore(state => state.closeEntityContextMenu)
  const activeExtensions = useActiveExtensions()
  const menuRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<{ left: number, top: number } | null>(null)

  const groups = useMemo(() => {
    if (!menu) return []
    const context = { entityId: menu.entityId }
    const commands = [...explorerCommands, ...activeExtensions.flatMap(ext => ext.commands || [])]
      .filter(cmd => cmd.contexts?.includes('entity-context-menu'))
      .filter(cmd => !cmd.isVisible || cmd.isVisible(context))

    // Group by category, preserving declaration order
    const byCategory = new Map<string, ExtensionCommand[]>()
    for (const cmd of commands) {
      const key = cmd.category || ''
      if (!byCategory.has(key)) byCategory.set(key, [])
      byCategory.get(key)!.push(cmd)
    }
    return Array.from(byCategory.values())
  }, [menu, activeExtensions])

  // Keep the menu inside the viewport once its size is known
  useLayoutEffect(() => {
    if (!menu || !menuRef.current) {
      setPosition(null)
      return
    }
    const rect = menuRef.current.getBoundingClientRect()
    const margin = 4
    setPosition({
      left: Math.max(margin, Math.min(menu.x, window.innerWidth - rect.width - margin)),
      top: Math.max(margin, Math.min(menu.y, window.innerHeight - rect.height - margin))
    })
  }, [menu, groups])

  useEffect(() => {
    if (!menu) return
    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return
      closeMenu()
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu()
    }
    const handleDismiss = () => closeMenu()
    window.addEventListener('pointerdown', handlePointerDown, true)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', handleDismiss)
    window.addEventListener('blur', handleDismiss)
    window.addEventListener('wheel', handleDismiss, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', handleDismiss)
      window.removeEventListener('blur', handleDismiss)
      window.removeEventListener('wheel', handleDismiss)
    }
  }, [menu, closeMenu])

  if (!menu || groups.length === 0) return null

  const context = { entityId: menu.entityId }

  return (
    <div
      ref={menuRef}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        position: 'fixed',
        left: position ? position.left : menu.x,
        top: position ? position.top : menu.y,
        visibility: position ? 'visible' : 'hidden',
        zIndex: 1000,
        backgroundColor: 'var(--bg-elevated)',
        border: '1px solid var(--ui-border)',
        borderRadius: '4px',
        padding: '4px 0',
        minWidth: '180px',
        boxShadow: '0 4px 12px var(--ui-shadow)'
      }}
    >
      {groups.map((commands, groupIndex) => (
        <div key={groupIndex}>
          {groupIndex > 0 && (
            <div style={{ height: '1px', margin: '4px 0', backgroundColor: 'var(--ui-border)' }} />
          )}
          {commands.map(cmd => {
            const enabled = !cmd.isEnabled || cmd.isEnabled(context)
            const Icon = cmd.icon
            return (
              <div
                key={cmd.id}
                className="context-menu-item"
                style={{
                  padding: '6px 12px',
                  cursor: enabled ? 'pointer' : 'default',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '13px',
                  color: 'var(--text-primary)',
                  opacity: enabled ? 1 : 0.4
                }}
                onMouseEnter={(e) => {
                  if (!enabled) return
                  e.currentTarget.style.backgroundColor = 'var(--bg-hover)'
                  e.currentTarget.style.color = 'var(--text-interactive)'
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'transparent'
                  e.currentTarget.style.color = 'var(--text-primary)'
                }}
                onClick={() => {
                  if (!enabled) return
                  closeMenu()
                  cmd.execute(context)
                }}
              >
                <div style={{ width: '16px', display: 'flex', justifyContent: 'center' }}>
                  {Icon && <Icon size={14} />}
                </div>
                <span style={{ flex: 1 }}>{cmd.label}</span>
                {cmd.shortcut && (
                  <span style={{ color: 'var(--text-secondary)', fontSize: '11px' }}>{cmd.shortcut}</span>
                )}
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}
