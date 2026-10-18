import type { IconComponent } from '../../types/engine'
import './controls.css'

export interface IconButtonProps {
  icon: IconComponent
  /** Tooltip and accessible name; icon buttons have no visible text */
  label: string
  onTrigger: () => void
  /** Shows the button as the active one of a set (e.g. the current layout) */
  selected?: boolean
}

/** Square, icon-only button for toolbars */
export function IconButton({ icon: Icon, label, onTrigger, selected }: IconButtonProps) {
  return (
    <button
      type="button"
      className="ctl ctl-icon-button"
      title={label}
      aria-label={label}
      aria-pressed={selected}
      data-on={selected || undefined}
      onClick={onTrigger}
    >
      <Icon size={14} />
    </button>
  )
}
