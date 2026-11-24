import { SettingsList } from '../../components/settings/SettingsList'
import { lookSettings } from './lookSettings'

/** Live playground for the visual aids; changes apply instantly and persist */
export function LookPanel() {
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '6px 8px', backgroundColor: 'var(--bg-header)', borderBottom: '1px solid var(--ui-border)' }}>
        <h3 style={{ margin: 0, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--text-secondary)' }}>
          Look
        </h3>
      </div>

      <div style={{ padding: '12px 12px 16px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: '20px' }}>
        <SettingsList specs={lookSettings} />
      </div>
    </div>
  )
}
