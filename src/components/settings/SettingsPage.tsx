import { Fragment, useEffect, useMemo } from 'react'
import { Cpu } from 'lucide-react'
import type { ExtensionSettingsSection } from '../../types/engine'
import type { SettingSpec } from '../../types/settings'
import { useLayoutStore } from '../../store/layoutStore'
import { useActiveExtensions } from '../../store/extensionStore'
import { ControlGroup } from '../controls'
import { PageShell } from '../page/PageShell'
import { SettingsList } from './SettingsList'
import { ExtensionsSettings } from './ExtensionsSettings'
import { coreSettingsSections } from './coreSettings'

const EXTENSIONS_TAB: ExtensionSettingsSection = { id: 'core.extensions', label: 'Extensions', icon: Cpu, component: ExtensionsSettings }

/**
 * Settings as a full-window page (PageShell): core tabs, the extension switchboard, then one tab
 * per active extension that contributes a `settingsSection`.
 */
export function SettingsPage() {
  const open = useLayoutStore(s => s.settingsOpen)
  const requestedTab = useLayoutStore(s => s.settingsTab)
  const openSettings = useLayoutStore(s => s.openSettings)
  const closeSettings = useLayoutStore(s => s.closeSettings)
  const activeExtensions = useActiveExtensions()

  const extensionSections = useMemo(() => activeExtensions
    .flatMap(ext => [
      ...(ext.settingsSection ? [ext.settingsSection] : []),
      ...(ext.settingsSections ?? [])
    ])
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

  const item = (section: ExtensionSettingsSection) => ({
    id: section.id,
    label: section.label,
    active: section.id === current.id,
    onClick: () => openSettings(section.id)
  })
  const Body = current.component

  return (
    <PageShell
      ariaLabel="Settings"
      heading={current.label}
      nav={{
        levelKey: 'settings',
        title: 'Settings',
        backLabel: 'Back to the app (Esc)',
        onBack: closeSettings,
        groups: [
          { items: [...coreSettingsSections, EXTENSIONS_TAB].map(item) },
          ...(extensionSections.length ? [{ heading: 'Extension settings', items: extensionSections.map(item) }] : [])
        ]
      }}
    >
      {current.settings && <SpecCards specs={current.settings} />}
      {Body && <Body />}
    </PageShell>
  )
}

/** Groups become cards; loose settings between groups are gathered into an untitled card. */
function SpecCards({ specs }: { specs: SettingSpec[] }) {
  const runs: SettingSpec[][] = []
  for (const spec of specs) {
    const last = runs[runs.length - 1]
    if (spec.kind !== 'group' && last && last[0].kind !== 'group') last.push(spec)
    else runs.push([spec])
  }
  return (
    <>
      {runs.map(run => (
        <Fragment key={run[0].id}>
          {run[0].kind === 'group'
            ? <SettingsList specs={run} />
            : <ControlGroup><SettingsList specs={run} /></ControlGroup>}
        </Fragment>
      ))}
    </>
  )
}
