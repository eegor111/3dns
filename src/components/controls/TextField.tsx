import type { IconComponent } from '../../types/engine'
import './controls.css'

export interface TextFieldProps {
  value: string
  onChange: (value: string) => void
  /** A real example of valid input, or what to search for */
  placeholder?: string
  /** Leading icon, e.g. a search glass */
  icon?: IconComponent
  /** Accessible name when there is no visible label */
  label: string
  type?: 'text' | 'search'
}

/** Single-line text input, full width */
export function TextField({ value, onChange, placeholder, icon: Icon, label, type = 'text' }: TextFieldProps) {
  return (
    <div className="ctl ctl-field">
      {Icon && <Icon size={14} />}
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}
