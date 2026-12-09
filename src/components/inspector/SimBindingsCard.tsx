import { getBindingsForEntity } from '../../store/bindingRegistry'
import { getVariable, useSimValue } from '../../store/variableRegistry'
import type { SimulationBinding } from '../../store/bindingRegistry'
import { Note, Telemetry } from '../../components/controls'

/** UCUM units shown the way people write them */
const DISPLAY_UNIT: Record<string, string> = { 'mm[Hg]': 'mmHg', '/min': 'per min', '1': '' }

/** Where the value sits in the binding's range (0–1): the same number that drives the 3D brightness and outline */
function bindingLevel(binding: SimulationBinding, value: number): number {
  const [lo, hi] = binding.valueRange
  return hi === lo ? 0.5 : Math.min(Math.max((value - lo) / (hi - lo), 0), 1)
}

function BindingRow({ binding }: { binding: SimulationBinding }) {
  const variable = getVariable(binding.variableId)
  const value = useSimValue(binding.variableId)
  if (!variable) return null
  const level = value === undefined ? 0 : bindingLevel(binding, value)
  const [normalLo, normalHi] = variable.normalRange
  const inRange = value === undefined || (value >= normalLo && value <= normalHi)
  const unit = DISPLAY_UNIT[variable.unit] ?? variable.unit
  return (
    <>
      <Telemetry
        label={variable.label}
        value={value === undefined ? '—' : value.toFixed(Math.abs(value) < 10 ? 2 : 0)}
        unit={unit}
        status={inRange ? 'ok' : 'warn'}
        title={`Resting range ${normalLo}–${normalHi}${unit ? ' ' + unit : ''}`}
      />
      {/* Level bar: how strongly this structure is lit right now */}
      <div
        aria-label={`Activity level ${Math.round(level * 100)} %`}
        style={{ height: 4, margin: '2px 0 6px', borderRadius: 2, background: 'var(--ui-border)', overflow: 'hidden' }}
      >
        <div style={{ width: `${level * 100}%`, height: '100%', background: 'var(--accent-selection)', transition: 'width 120ms linear' }} />
      </div>
      {(binding.description || variable.description) && <Note>{binding.description ?? variable.description}</Note>}
    </>
  )
}

/**
 * Generic Inspector card for any simulation that drives the selected entity.
 * The Inspector adds it automatically for every extension that owns a binding on the selection;
 * extensions only declare `bindings` (with an optional `description`) and `variables`.
 */
export function SimBindingsCard({ entityId, ownerExtensionId }: { entityId: string; ownerExtensionId: string }) {
  const bindings = getBindingsForEntity(entityId).filter((b) => b.ownerExtensionId === ownerExtensionId)
  // One row per variable, even if several of the entity's groups are bound to it
  const seen = new Set<string>()
  const unique = bindings.filter((b) => (seen.has(b.variableId) ? false : (seen.add(b.variableId), true)))
  const source = unique.length > 0 ? getVariable(unique[0].variableId)?.source : undefined
  return (
    <>
      {unique.map((b) => (
        <BindingRow key={b.id} binding={b} />
      ))}
      <Note>Live while the simulation plays. Brightness and outline follow the bar above.</Note>
      {source && (
        <Note>
          Source: {source.authors ? `${source.authors}, ` : ''}
          {source.title}
          {source.year ? ` (${source.year})` : ''}
        </Note>
      )}
    </>
  )
}
