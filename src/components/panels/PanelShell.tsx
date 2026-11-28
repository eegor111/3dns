import type { ReactNode } from 'react'
import { Settings } from 'lucide-react'
import { IconButton } from '../controls'
import { useLayoutStore } from '../../store/layoutStore'
import './panels.css'

export interface PanelShellProps {
  /** Shown in the header, in the same style for every panel */
  title: string
  /** Settings tab id; when given, a gear button in the header opens it */
  settingsId?: string
  /** Extra header buttons, left of the gear (e.g. IconButtons) */
  actions?: ReactNode
  /** Row under the header, e.g. <Tabs> */
  toolbar?: ReactNode
  /**
   * 'stack' (default): padded, scrolling column with the standard gap between sections.
   * 'fill': the content gets the whole area and lays itself out (e.g. a chat with a fixed input).
   */
  layout?: 'stack' | 'fill'
  children: ReactNode
}

/**
 * Frame for a sidebar panel: header (title, actions, settings gear), optional toolbar, body.
 * Extensions write only their content; spacing, header look and scrolling live here.
 */
export function PanelShell({ title, settingsId, actions, toolbar, layout = 'stack', children }: PanelShellProps) {
  return (
    <div className="panel">
      <header className="panel-head">
        <h3 className="panel-title">{title}</h3>
        {(actions || settingsId) && (
          <div className="panel-actions">
            {actions}
            {settingsId && (
              <IconButton
                icon={Settings}
                label={`${title} settings`}
                onTrigger={() => useLayoutStore.getState().openSettings(settingsId)}
              />
            )}
          </div>
        )}
      </header>
      {toolbar && <div className="panel-toolbar">{toolbar}</div>}
      <div className="panel-body" data-layout={layout}>{children}</div>
    </div>
  )
}
