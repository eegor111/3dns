import { useEffect, useMemo } from 'react'
import { X, Cpu } from 'lucide-react'
import type { ExtensionSettingsSection } from '../../types/engine'
import { useLayoutStore } from '../../store/layoutStore'
import { useActiveExtensions } from '../../store/extensionStore'
import { SettingsList } from './SettingsList'
import { ExtensionsSettings } from './ExtensionsSettings'
import { coreSettingsSections } from './coreSettings'
import './settings.css'

const EXTENSIONS_TAB: ExtensionSettingsSection = { id: 'core.extensions', label: 'Extensions', icon: Cpu, component: ExtensionsSettings }

/**
 * The one place for preferences: core tabs, the extension switchboard, then one tab per
 * active extension that contributes a `settingsSection`.
 */
export function SettingsModal() {
  const open = useLayoutStore(s => s.settingsOpen)
  const requestedTab = useLayoutStore(s => s.settingsTab)
  const openSettings = useLayoutStore(s => s.openSettings)
  const closeSettings = useLayoutStore(s => s.closeSettings)
  const activeExtensions = useActiveExtensions()

  const extensionSections = useMemo(() => activeExtensions
    .flatMap(ext => (ext.settingsSection ? [ext.settingsSection] : []))
    .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0) || a.label.localeCompare(b.label)),
  [activeExtensions])

  const allSections = useMemo(() => [...coreSettingsSections, EXTENSIONS_TAB, ...extensionSections], [extensionSections])
  // A remembered tab can vanish (its extension was switched off); fall back to the first tab
  const current = allSections.find(s => s.id === requestedTab) ?? allSections[0]

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeSettings() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, closeSettings])

  if (!open) return null

  const navItem = (section: ExtensionSettingsSection) => {
    const Icon = section.icon
    return (
      <button
        key={section.id}
        type="button"
        className="settings-nav-item"
        title={section.label}
        data-on={section.id === current.id}
        onClick={() => openSettings(section.id)}
      >
        {Icon && <Icon size={16} />}
        <span>{section.label}</span>
      </button>
    )
  }

  const Body = current.component

  return (
    <div className="modal-overlay" onClick={closeSettings}>
      <div className="settings-modal" role="dialog" aria-modal="true" aria-label="Settings" onClick={e => e.stopPropagation()}>
        <nav className="settings-nav">
          <div className="settings-nav-title">Settings</div>
          {coreSettingsSections.map(navItem)}
          <div className="settings-nav-divider" />
          {navItem(EXTENSIONS_TAB)}
          {extensionSections.length > 0 && <div className="settings-nav-heading">Extension settings</div>}
          {extensionSections.map(navItem)}
        </nav>
        <section className="settings-content">
          <header className="settings-content-head">
            <span>{current.label}</span>
            <button type="button" className="settings-close" onClick={closeSettings} aria-label="Close settings" title="Close (Esc)">
              <X size={16} />
            </button>
          </header>
          <div className="settings-content-body">
            {current.settings && <SettingsList specs={current.settings} />}
            {Body && <Body />}
          </div>
        </section>
      </div>
    </div>
  )
}
