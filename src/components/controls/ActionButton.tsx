import type { IconComponent } from '../../types/engine'
import './controls.css'

export interface ActionButtonProps {
  label: string
  icon?: IconComponent
  onTrigger: () => void
  /**
   * 'default': outlined secondary button (use for almost everything).
   * 'primary': filled accent button; at most one per view, for the main action.
   * 'danger':  outlined, turns red on hover; for destructive actions.
   */
  tone?: 'default' | 'primary' | 'danger'
  title?: string
  disabled?: boolean
}

/** Momentary action button */
export function ActionButton({ label, icon: Icon, onTrigger, tone = 'default', title, disabled }: ActionButtonProps) {
  return (
    <button
      type="button"
      className="ctl ctl-button"
      data-tone={tone}
      data-disabled={disabled || undefined}
      disabled={disabled}
      title={title}
      onClick={onTrigger}
    >
      {Icon && <Icon size={14} />}
      {label}
    </button>
  )
}
