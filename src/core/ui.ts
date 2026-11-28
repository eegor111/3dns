/**
 * Public UI primitives exposed by Core (`@core/ui`).
 * Only needed by extensions that render custom React views.
 */
export {
  Toggle,
  Slider,
  Choice,
  ActionButton,
  ActionGrid,
  IconButton,
  TextField,
  List,
  ListItem,
  Telemetry,
  Note,
  ControlGroup,
  Tabs
} from '../components/controls'

export type {
  ToggleProps,
  SliderProps,
  ChoiceProps,
  ChoiceOption,
  ActionButtonProps,
  ActionGridProps,
  ActionGridItem,
  IconButtonProps,
  TextFieldProps,
  ListProps,
  ListItemProps,
  TelemetryProps,
  TelemetryStatus,
  NoteProps,
  ControlGroupProps,
  TabsProps,
  TabItem
} from '../components/controls'

export { PanelShell } from '../components/panels/PanelShell'
export type { PanelShellProps } from '../components/panels/PanelShell'
export { FlagButton } from '../components/FlagDialog'
export { SettingsList } from '../components/settings/SettingsList'
export { AssemblyIcon } from '../components/icons/AssemblyIcon'
export { RegionIcon } from '../components/icons/RegionIcon'
export { MeshIcon } from '../components/icons/MeshIcon'
export { ViewIcon, ViewOffIcon } from '../components/icons/ViewIcon'
