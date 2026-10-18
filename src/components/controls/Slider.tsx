import { useId, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent } from 'react'
import { unitSpacing } from './format'
import { RowLabel } from './RowLabel'
import './controls.css'

export interface SliderProps {
  label: string
  description?: string
  min: number
  max: number
  step?: number
  unit?: string
  value: number
  onChange: (value: number) => void
  /** Custom text for the value box while it is not being edited; defaults to the value with as many decimals as `step` has */
  format?: (value: number) => string
  /** Optional captions under the track ends, e.g. ['Snappy', 'Cinematic'] */
  ends?: [string, string]
  disabled?: boolean
}

const decimalsOf = (step: number) => {
  const s = String(step)
  return s.includes('.') ? s.length - s.indexOf('.') - 1 : 0
}

/**
 * Number control: track plus an editable value box.
 * Typing a number and pressing Enter (or leaving the box) commits it, clamped to [min, max]
 * and snapped to `step`. Escape cancels. Arrow up/down in the box nudge by one step.
 */
export function Slider({ label, description, min, max, step = 1, unit, value, onChange, format, ends, disabled }: SliderProps) {
  const id = useId()
  const decimals = decimalsOf(step)
  const [draft, setDraft] = useState<string | null>(null)
  const cancelRef = useRef(false)

  const fill = max > min ? ((value - min) / (max - min)) * 100 : 0
  const shown = draft ?? (format ? format(value) : value.toFixed(decimals))

  const normalize = (raw: number) => {
    const clamped = Math.min(max, Math.max(min, raw))
    const snapped = min + Math.round((clamped - min) / step) * step
    return Number(Math.min(max, snapped).toFixed(decimals))
  }

  const commit = () => {
    if (draft === null) return
    const parsed = Number(draft.trim().replace(',', '.'))
    if (draft.trim() !== '' && Number.isFinite(parsed)) {
      const next = normalize(parsed)
      if (next !== value) onChange(next)
    }
    setDraft(null)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.currentTarget.blur()
    } else if (e.key === 'Escape') {
      cancelRef.current = true
      e.currentTarget.blur()
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const next = normalize(value + (e.key === 'ArrowUp' ? step : -step))
      if (next !== value) onChange(next)
      setDraft(next.toFixed(decimals))
    }
  }

  const handleBlur = () => {
    if (cancelRef.current) {
      cancelRef.current = false
      setDraft(null)
      return
    }
    commit()
  }

  return (
    <div className="ctl ctl-row ctl-row--slider" data-disabled={disabled || undefined}>
      <RowLabel label={label} description={description} htmlFor={id} />
      <div className="ctl-slider-track">
        <input
          id={id}
          type="range"
          className="ctl-range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          style={{ '--ctl-fill': `${fill}%` } as CSSProperties}
        />
        {ends && (
          <div className="ctl-slider-ends">
            <span>{ends[0]}</span>
            <span>{ends[1]}</span>
          </div>
        )}
      </div>
      <div className="ctl-valuebox" onClick={(e) => e.currentTarget.querySelector('input')?.focus()}>
        <input
          type="text"
          inputMode="decimal"
          aria-label={`${label} value`}
          value={shown}
          disabled={disabled}
          style={{ width: `${Math.max(3, shown.length)}ch` }}
          onFocus={(e) => { setDraft(value.toFixed(decimals)); e.currentTarget.select() }}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
        />
        {unit && <span className="ctl-unit">{unitSpacing(unit)}{unit}</span>}
      </div>
    </div>
  )
}
