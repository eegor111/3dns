import { useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { IconComponent } from '../../types/engine'
import { usePersistedState } from '../../store/uiStateStore'
import './controls.css'

export interface ControlGroupProps {
  /** Section heading; omit for an untitled block of rows */
  title?: string
  icon?: IconComponent
  /** Small text or element on the right of the heading, e.g. "Live" */
  aside?: ReactNode
  /**
   * 'selection' marks a section about the selected entity: a cyan rail and title
   * (accent-selection), so data about the selection groups visually across panels.
   */
  tone?: 'default' | 'selection'
  /** Allow collapsing/expanding this section by clicking its heading */
  collapsible?: boolean
  /** Initial collapsed state when the user has not toggled this section yet (defaults to true when collapsible) */
  defaultCollapsed?: boolean
  /** Stable persistence key for the collapsed state (auto-filled by SettingsList from group id) */
  collapseId?: string
  children: ReactNode
}

function CollapsibleControlGroup({
  title,
  icon: Icon,
  aside,
  tone = 'default',
  defaultCollapsed = true,
  collapseId,
  children
}: ControlGroupProps) {
  const persistKey = collapseId ?? (title ? `group:${title}` : null)
  const [persistedCollapsed, setPersistedCollapsed] = usePersistedState<boolean>(
    `section:${persistKey ?? 'anonymous'}`,
    defaultCollapsed
  )
  const [localCollapsed, setLocalCollapsed] = useState(defaultCollapsed)

  const collapsed = persistKey ? persistedCollapsed : localCollapsed
  const toggle = () => {
    if (persistKey) setPersistedCollapsed(c => !c)
    else setLocalCollapsed(c => !c)
  }

  return (
    <section className="ctl ctl-section" data-tone={tone} data-collapsed={collapsed}>
      <button
        type="button"
        className="ctl-section-head ctl-section-head--collapsible"
        aria-expanded={!collapsed}
        onClick={toggle}
      >
        <span className="ctl-section-title">
          {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
          {Icon && <Icon size={14} />}
          {title}
        </span>
        {aside && <span className="ctl-section-aside">{aside}</span>}
      </button>
      {!collapsed && children}
    </section>
  )
}

/** Section: a plain heading over a list of divided rows (optionally collapsible and auto-persisted) */
export function ControlGroup(props: ControlGroupProps) {
  if (props.collapsible && (props.title || props.aside)) {
    return <CollapsibleControlGroup {...props} />
  }

  const { title, icon: Icon, aside, tone = 'default', children } = props
  return (
    <section className="ctl ctl-section" data-tone={tone}>
      {(title || aside) && (
        <header className="ctl-section-head">
          <span className="ctl-section-title">
            {Icon && <Icon size={14} />}
            {title}
          </span>
          {aside && <span className="ctl-section-aside">{aside}</span>}
        </header>
      )}
      {children}
    </section>
  )
}
