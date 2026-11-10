import type { ReactNode } from 'react'
import './controls.css'

export interface ListProps {
  children: ReactNode
  /** Scrolls inside this height (px) when the items don't fit */
  maxHeight?: number
}

/** Vertical list of ListItems */
export function List({ children, maxHeight }: ListProps) {
  return (
    <div className="ctl ctl-list" style={maxHeight ? { maxHeight } : undefined}>
      {children}
    </div>
  )
}

export interface ListItemProps {
  title: string
  /** Second line, smaller and muted */
  subtitle?: string
  /** Small text or element before the title, e.g. a rank */
  leading?: ReactNode
  /** Small text or element after the title, e.g. a count or a badge */
  trailing?: ReactNode
  /** Highlighted as the chosen item of this list */
  selected?: boolean
  /** Tooltip */
  hint?: string
  onClick: () => void
  onMouseEnter?: () => void
  onMouseLeave?: () => void
}

/** One clickable item: [leading] title / subtitle ────── [trailing] */
export function ListItem({ title, subtitle, leading, trailing, selected, hint, onClick, onMouseEnter, onMouseLeave }: ListItemProps) {
  return (
    <button
      type="button"
      className="ctl-item"
      data-on={selected || undefined}
      title={hint}
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {leading !== undefined && <span className="ctl-item-leading">{leading}</span>}
      <span className="ctl-item-text">
        <span className="ctl-item-title">{title}</span>
        {subtitle && <span className="ctl-item-sub">{subtitle}</span>}
      </span>
      {trailing !== undefined && <span className="ctl-item-trailing">{trailing}</span>}
    </button>
  )
}
