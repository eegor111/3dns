import type { ReactNode } from 'react'
import { unitSpacing } from './format'
import './controls.css'

export type TelemetryStatus = 'ok' | 'warn' | 'err'

export interface TelemetryProps {
  label: string
  value: ReactNode
  unit?: string
  /** Shows a small status dot before the value */
  status?: TelemetryStatus
  /** Full value as a tooltip, useful when the value is truncated */
  title?: string
}

/** Read-only property row: muted label left, value right */
export function Telemetry({ label, value, unit, status, title }: TelemetryProps) {
  return (
    <div className="ctl ctl-prop">
      <span className="ctl-prop-label">{label}</span>
      <span className="ctl-prop-value" title={title}>
        {status && <span className="ctl-status" data-status={status} aria-label={status} />}
        <span>
          {value}
          {unit && <span className="ctl-unit">{unitSpacing(unit)}{unit}</span>}
        </span>
      </span>
    </div>
  )
}
