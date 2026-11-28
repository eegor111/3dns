import type { ReactNode } from 'react'
import './controls.css'

export interface TabItem<T extends string> {
  id: T
  label: string
}

export interface TabsProps<T extends string> {
  /** Accessible name of the tab list */
  label: string
  tabs: TabItem<T>[]
  value: T
  onChange: (id: T) => void
  /** Small text or element on the right end of the tab row */
  aside?: ReactNode
}

/** Row of text tabs with an underline on the active one (fits PanelShell's toolbar slot) */
export function Tabs<T extends string>({ label, tabs, value, onChange, aside }: TabsProps<T>) {
  return (
    <div className="ctl ctl-tabs" role="tablist" aria-label={label}>
      {tabs.map(tab => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          className="ctl-tab"
          aria-selected={tab.id === value}
          data-on={tab.id === value || undefined}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
      {aside && <span className="ctl-tabs-aside">{aside}</span>}
    </div>
  )
}
