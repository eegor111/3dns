import type { ReactNode } from 'react'
import type { IconComponent } from '../../types/engine'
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
  children: ReactNode
}

/** Section: a plain heading over a list of divided rows */
export function ControlGroup({ title, icon: Icon, aside, tone = 'default', children }: ControlGroupProps) {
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
