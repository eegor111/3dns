import type { ActionSetting, ActionsSetting, ChoiceSetting, CustomSetting, GroupSetting, SettingSpec, SliderSetting, TelemetrySetting, ToggleSetting } from '../../types/settings'
import { ActionButton, ActionGrid, Choice, ControlGroup, Slider, Telemetry, Toggle } from '../controls'
import { useMissingRequirements } from '../../store/extensionStore'

/** Why a setting is greyed out; passed down from a group to its children */
interface Gate {
  disabled: boolean
  /** e.g. "Needs Three.js" */
  reason?: string
}

const OPEN: Gate = { disabled: false }

const withReason = (description: string | undefined, gate: Gate) =>
  gate.reason ? [description, gate.reason].filter(Boolean).join(' · ') : description

/**
 * Renders a list of setting specs with the control primitives.
 * Domain-agnostic: it only knows spec kinds, never what a setting means.
 */
export function SettingsList({ specs, scope, gate = OPEN }: { specs: SettingSpec[]; scope?: string; gate?: Gate }) {
  return (
    <>
      {specs.map(spec => (
        spec.showIf
          ? <Conditional key={spec.id} spec={spec} scope={scope} gate={gate} />
          : <Gated key={spec.id} spec={spec} scope={scope} gate={gate} />
      ))}
    </>
  )
}

function Conditional({ spec, scope, gate }: { spec: SettingSpec; scope?: string; gate: Gate }) {
  const visible = spec.showIf!.useValue()
  return visible ? <Gated spec={spec} scope={scope} gate={gate} /> : null
}

/** Greys the setting out while it is `disabled` or an extension it `requires` is off */
function Gated({ spec, scope, gate }: { spec: SettingSpec; scope?: string; gate: Gate }) {
  const missing = useMissingRequirements(spec.requires)
  const own: Gate = spec.disabled
    ? { disabled: true, reason: spec.disabled }
    : missing.length > 0
      ? { disabled: true, reason: `Needs ${missing.join(', ')}` }
      : gate
  return <SettingView spec={spec} scope={scope} gate={gate.disabled ? gate : own} />
}

function SettingView({ spec, scope, gate }: { spec: SettingSpec; scope?: string; gate: Gate }) {
  switch (spec.kind) {
    case 'toggle': return <ToggleView spec={spec} gate={gate} />
    case 'slider': return <SliderView spec={spec} gate={gate} />
    case 'choice': return <ChoiceView spec={spec} gate={gate} />
    case 'action': return <ActionView spec={spec} gate={gate} />
    case 'actions': return <ActionsView spec={spec} gate={gate} />
    case 'telemetry': return <TelemetryView spec={spec} />
    case 'group': return <GroupView spec={spec} scope={scope} gate={gate} />
    case 'custom': return <CustomView spec={spec} />
  }
}

function ToggleView({ spec, gate }: { spec: ToggleSetting; gate: Gate }) {
  const value = spec.bind.useValue()
  return <Toggle label={spec.label} description={withReason(spec.description, gate)} icon={spec.icon} aside={spec.aside} value={value} onChange={spec.bind.set} disabled={gate.disabled} />
}

function SliderView({ spec, gate }: { spec: SliderSetting; gate: Gate }) {
  const value = spec.bind.useValue()
  return (
    <Slider
      label={spec.label}
      description={withReason(spec.description, gate)}
      disabled={gate.disabled}
      min={spec.min}
      max={spec.max}
      step={spec.step}
      unit={spec.unit}
      ends={spec.ends}
      format={spec.format}
      value={value}
      onChange={spec.bind.set}
    />
  )
}

function ChoiceView({ spec, gate }: { spec: ChoiceSetting; gate: Gate }) {
  const value = spec.bind.useValue()
  return (
    <Choice
      label={spec.label}
      description={withReason(spec.description, gate)}
      disabled={gate.disabled}
      options={spec.options}
      layout={spec.layout}
      value={value}
      onChange={spec.bind.set}
    />
  )
}

function ActionView({ spec, gate }: { spec: ActionSetting; gate: Gate }) {
  return (
    <div className="ctl ctl-row ctl-row--action">
      <ActionButton label={spec.label} icon={spec.icon} tone={spec.tone} title={withReason(spec.description, gate)} onTrigger={spec.run} disabled={gate.disabled} />
    </div>
  )
}

function ActionsView({ spec, gate }: { spec: ActionsSetting; gate: Gate }) {
  return (
    <ActionGrid
      label={spec.label ?? gate.reason}
      description={spec.label ? withReason(spec.description, gate) : spec.description}
      disabled={gate.disabled}
      columns={spec.columns}
      items={spec.actions.map(a => ({ id: a.id, label: a.label, title: a.title, icon: a.icon, onTrigger: a.run }))}
    />
  )
}

function TelemetryView({ spec }: { spec: TelemetrySetting }) {
  const value = spec.source.useValue()
  const text = spec.format ? spec.format(value) : String(value)
  return <Telemetry label={spec.label} value={text} unit={spec.unit} status={spec.status?.(value)} />
}

function GroupView({ spec, scope, gate }: { spec: GroupSetting; scope?: string; gate: Gate }) {
  const collapseId = scope ? `${scope}.${spec.id}` : spec.id
  return (
    <ControlGroup
      title={spec.title}
      icon={spec.icon}
      aside={gate.reason ?? spec.aside}
      collapsible={spec.collapsible}
      defaultCollapsed={spec.defaultCollapsed}
      collapseId={collapseId}
    >
      <SettingsList specs={spec.children} scope={collapseId} gate={gate.disabled ? { disabled: true } : OPEN} />
    </ControlGroup>
  )
}

function CustomView({ spec }: { spec: CustomSetting }) {
  const Component = spec.component
  return <Component />
}
