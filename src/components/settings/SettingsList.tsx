import type { ActionSetting, ActionsSetting, ChoiceSetting, CustomSetting, GroupSetting, SettingSpec, SliderSetting, TelemetrySetting, ToggleSetting } from '../../types/settings'
import { ActionButton, ActionGrid, Choice, ControlGroup, Slider, Telemetry, Toggle } from '../controls'

/**
 * Renders a list of setting specs with the control primitives.
 * Domain-agnostic: it only knows spec kinds, never what a setting means.
 */
export function SettingsList({ specs }: { specs: SettingSpec[] }) {
  return (
    <>
      {specs.map(spec => (
        spec.showIf
          ? <Conditional key={spec.id} spec={spec} />
          : <SettingView key={spec.id} spec={spec} />
      ))}
    </>
  )
}

function Conditional({ spec }: { spec: SettingSpec }) {
  const visible = spec.showIf!.useValue()
  return visible ? <SettingView spec={spec} /> : null
}

function SettingView({ spec }: { spec: SettingSpec }) {
  switch (spec.kind) {
    case 'toggle': return <ToggleView spec={spec} />
    case 'slider': return <SliderView spec={spec} />
    case 'choice': return <ChoiceView spec={spec} />
    case 'action': return <ActionView spec={spec} />
    case 'actions': return <ActionsView spec={spec} />
    case 'telemetry': return <TelemetryView spec={spec} />
    case 'group': return <GroupView spec={spec} />
    case 'custom': return <CustomView spec={spec} />
  }
}

function ToggleView({ spec }: { spec: ToggleSetting }) {
  const value = spec.bind.useValue()
  return <Toggle label={spec.label} description={spec.description} icon={spec.icon} value={value} onChange={spec.bind.set} />
}

function SliderView({ spec }: { spec: SliderSetting }) {
  const value = spec.bind.useValue()
  return (
    <Slider
      label={spec.label}
      description={spec.description}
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

function ChoiceView({ spec }: { spec: ChoiceSetting }) {
  const value = spec.bind.useValue()
  return (
    <Choice
      label={spec.label}
      description={spec.description}
      options={spec.options}
      layout={spec.layout}
      value={value}
      onChange={spec.bind.set}
    />
  )
}

function ActionView({ spec }: { spec: ActionSetting }) {
  return (
    <div className="ctl ctl-row ctl-row--action">
      <ActionButton label={spec.label} icon={spec.icon} tone={spec.tone} title={spec.description} onTrigger={spec.run} />
    </div>
  )
}

function ActionsView({ spec }: { spec: ActionsSetting }) {
  return (
    <ActionGrid
      label={spec.label}
      description={spec.description}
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

function GroupView({ spec }: { spec: GroupSetting }) {
  return (
    <ControlGroup title={spec.title} icon={spec.icon} aside={spec.aside}>
      <SettingsList specs={spec.children} />
    </ControlGroup>
  )
}

function CustomView({ spec }: { spec: CustomSetting }) {
  const Component = spec.component
  return <Component />
}
