import type React from 'react'
import type { IconComponent } from './engine'
import type { ChoiceOption } from '../components/controls'

/**
 * Settings as data. A module describes WHAT can be set; the core settings renderer
 * decides HOW it looks (which control primitive draws it). See src/store/bind.ts for
 * connecting a spec to a store field.
 */

/** Read access to a value, usable inside React (subscribes) and outside it (agent, search, presets) */
export interface ValueSource<T> {
  /** React hook: re-renders the caller when the value changes. Call only at the top of a component. */
  useValue(): T
  /** Current value, outside React */
  get(): T
}

/** Read and write access to a value */
export interface Binding<T> extends ValueSource<T> {
  set(value: T): void
}

interface SettingBase {
  /** Unique within its section; together with the section id it identifies the setting app-wide */
  id: string
  label: string
  description?: string
  /** Rendered only while this boolean is true (e.g. a speed slider under its on/off toggle) */
  showIf?: ValueSource<boolean>
  /**
   * Extension / capability ids this setting only works with (e.g. ['threejs'] for a 3D-only toggle).
   * While one is off, the setting is greyed out with a note saying which; on a group, its whole content is.
   */
  requires?: string[]
  /** Greys the setting out on purpose; the text is shown as the reason (e.g. "Coming later") */
  disabled?: string
}

export interface ToggleSetting extends SettingBase {
  kind: 'toggle'
  icon?: IconComponent
  /** Short muted note next to the title, e.g. a GPU cost ('Low') */
  aside?: string
  bind: Binding<boolean>
}

export interface SliderSetting extends SettingBase {
  kind: 'slider'
  min: number
  max: number
  step?: number
  unit?: string
  /** Captions under the two ends of the track */
  ends?: [string, string]
  format?(value: number): string
  bind: Binding<number>
}

export interface ChoiceSetting<T extends string | number = string | number> extends SettingBase {
  kind: 'choice'
  options: ChoiceOption<T>[]
  /** Defaults to 'auto': a segmented control for up to 3 options, a dropdown for more */
  layout?: 'auto' | 'segmented' | 'dropdown'
  bind: Binding<T>
}

export interface ActionSetting extends SettingBase {
  kind: 'action'
  icon?: IconComponent
  /** 'primary' fills the button with the accent; use it for at most one action per view */
  tone?: 'default' | 'primary' | 'danger'
  run(): void
}

/** A row of momentary buttons, e.g. presets that jump a value to a known point */
export interface ActionsSetting extends Omit<SettingBase, 'label'> {
  kind: 'actions'
  label?: string
  /** Columns when the row stacks in a narrow container */
  columns?: number
  actions: { id: string; label: string; title?: string; icon?: IconComponent; run(): void }[]
}

export interface TelemetrySetting extends SettingBase {
  kind: 'telemetry'
  unit?: string
  source: ValueSource<unknown>
  /** Turns the raw value into display text; defaults to String(value) */
  format?(value: unknown): React.ReactNode
  status?(value: unknown): 'ok' | 'warn' | 'err' | undefined
}

export interface GroupSetting extends Omit<SettingBase, 'label'> {
  kind: 'group'
  title: string
  icon?: IconComponent
  aside?: React.ReactNode
  /** Allow collapsing/expanding this section (state persists automatically) */
  collapsible?: boolean
  /** Start collapsed until the user expands it */
  defaultCollapsed?: boolean
  children: SettingSpec[]
}

/** Escape hatch for UI no primitive covers yet. Prefer adding a primitive once a pattern repeats. */
export interface CustomSetting extends Omit<SettingBase, 'label'> {
  kind: 'custom'
  label?: string
  component: React.FC
}

export type SettingSpec =
  | ToggleSetting
  | SliderSetting
  | ChoiceSetting
  | ActionSetting
  | ActionsSetting
  | TelemetrySetting
  | GroupSetting
  | CustomSetting
