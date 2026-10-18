import type { IconComponent } from '../../types/engine'
import { RowLabel } from './RowLabel'
import './controls.css'

export interface ToggleProps {
  label: string
  description?: string
  icon?: IconComponent
  value: boolean
  onChange: (value: boolean) => void
  disabled?: boolean
}

/** Boolean control: the whole row is clickable, a switch sits on the right */
export function Toggle({ label, description, icon, value, onChange, disabled }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      disabled={disabled}
      className="ctl ctl-row ctl-row--toggle"
      data-on={value}
      data-disabled={disabled || undefined}
      onClick={() => onChange(!value)}
    >
      <RowLabel label={label} description={description} icon={icon} />
      <span className="ctl-switch" aria-hidden="true" />
    </button>
  )
}
