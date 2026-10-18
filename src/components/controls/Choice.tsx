import { useId } from 'react'
import { ChevronDown } from 'lucide-react'
import { RowLabel } from './RowLabel'
import './controls.css'

export interface ChoiceOption<T extends string | number> {
  value: T
  label: string
  /** Tooltip, e.g. a longer explanation of the option */
  title?: string
}

export interface ChoiceProps<T extends string | number> {
  label?: string
  description?: string
  options: ChoiceOption<T>[]
  value: T
  onChange: (value: T) => void
  /**
   * 'segmented': all options side by side (best for 2-3 short options).
   * 'dropdown':  a select menu (best for 4+ options, or long labels).
   * 'auto' (default) picks segmented for up to 3 options, dropdown otherwise.
   */
  layout?: 'auto' | 'segmented' | 'dropdown'
  disabled?: boolean
}

/** Pick-one control */
export function Choice<T extends string | number>({ label, description, options, value, onChange, layout = 'auto', disabled }: ChoiceProps<T>) {
  const id = useId()
  const resolved = layout === 'auto' ? (options.length <= 3 ? 'segmented' : 'dropdown') : layout
  const selectedIndex = options.findIndex(o => o.value === value)

  const control = resolved === 'segmented' ? (
    <div role="radiogroup" aria-label={label} className="ctl-segmented">
      {options.map(opt => {
        const on = opt.value === value
        return (
          <button
            key={String(opt.value)}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            className="ctl-segment"
            data-on={on}
            title={opt.title}
            onClick={() => onChange(opt.value)}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  ) : (
    <div className="ctl-select-wrap">
      {/* Option values are indices so numeric and string values both round-trip through the DOM */}
      <select
        id={id}
        className="ctl-select"
        value={selectedIndex >= 0 ? String(selectedIndex) : ''}
        disabled={disabled}
        onChange={(e) => {
          const opt = options[Number(e.target.value)]
          if (opt) onChange(opt.value)
        }}
      >
        {selectedIndex < 0 && <option value="" disabled hidden />}
        {options.map((opt, i) => (
          <option key={String(opt.value)} value={String(i)} title={opt.title}>{opt.label}</option>
        ))}
      </select>
      <ChevronDown size={14} className="ctl-select-chevron" aria-hidden="true" />
    </div>
  )

  return (
    <div className="ctl ctl-row ctl-row--choice" data-disabled={disabled || undefined}>
      {label && <RowLabel label={label} description={description} htmlFor={resolved === 'dropdown' ? id : undefined} />}
      <div className="ctl-control">{control}</div>
    </div>
  )
}
