import type { CSSProperties } from 'react'
import type { IconComponent } from '../../types/engine'
import { RowLabel } from './RowLabel'
import './controls.css'

export interface ActionGridItem {
  id: string
  label: string
  icon?: IconComponent
  /** Tooltip, e.g. a longer description of what the button does */
  title?: string
  onTrigger: () => void
}

export interface ActionGridProps {
  label?: string
  description?: string
  items: ActionGridItem[]
  /** Columns when the row stacks in a narrow container; defaults to 3 when the item count divides by 3, else 2 */
  columns?: number
  disabled?: boolean
}

/**
 * A row of momentary buttons (presets, snap-to views). Each press fires; nothing stays selected.
 * Side by side in wide containers, a grid of `columns` in narrow ones.
 */
export function ActionGrid({ label, description, items, columns, disabled }: ActionGridProps) {
  const cols = columns ?? (items.length % 3 === 0 ? 3 : 2)
  return (
    <div className="ctl ctl-row ctl-row--buttons" data-disabled={disabled || undefined}>
      {label && <RowLabel label={label} description={description} />}
      <div className="ctl-control">
        <div className="ctl-buttons" style={{ '--ctl-cols': cols } as CSSProperties}>
          {items.map(item => {
            const Icon = item.icon
            return (
              <button key={item.id} type="button" className="ctl-button" title={item.title} disabled={disabled} onClick={item.onTrigger}>
                {Icon && <Icon size={14} />}
                {item.label}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
