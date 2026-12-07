/**
 * Public contract types exposed by Core to extensions (`@core/types`).
 * Pure TypeScript types — zero runtime code, zero React dependency.
 */
export type {
  IconComponent,
  ExtensionSidebarPanel,
  InspectorContribution,
  ExtensionSettingsSection,
  CommandContext,
  ExtensionCommand,
  ExtensionCanvas,
  ExtensionBottomPanel,
  ExtensionStatusBarItem,
  ExtensionTreeItem,
  ExtensionTree,
  ExtensionSearchResult,
  ExtensionSearchProvider,
  EntityBreadcrumb,
  EntityDetailRow,
  EntityMetadata,
  EntityMetadataResolver,
  EntityResolveContext,
  ExtensionManifest,
  VariableDescriptor,
  VariableSource,
  SimulationModel,
  ModelParameter,
  SimulationScenario,
  ScenarioEvent,
  EvidenceGrade,
  SimulationBinding,
  VisualChannel,
  StatementSource,
  Statement,
  StatementHit,
  RelationInfo,
  TopicTag,
  TopicTaggedSource,
  TopicDefinition,
  TopicHighlightedEntity,
  TopicSearchResult
} from '../types/engine'

export type {
  ValueSource,
  Binding,
  ToggleSetting,
  SliderSetting,
  ChoiceSetting,
  ActionSetting,
  ActionsSetting,
  TelemetrySetting,
  GroupSetting,
  CustomSetting,
  SettingSpec
} from '../types/settings'

export type {
  FlagTargetType,
  IssueCategory,
  FlagType,
  FlagStatus,
  ReviewFlag,
  NewFlagInput
} from '../types/flag'

export type { TransportState, TickCallback, StepCallback } from '../store/useStore'
export type { LayoutState, PanelRefEntry } from '../store/layoutStore'
export type {
  RgbTuple,
  EntitySurfaceKind,
  EntityNode,
  EntityFile,
  ActiveEntityFile,
  EntityVertexColors,
  EntitySourceRegistration,
  EntitySourcePatch
} from '../store/entityRegistry'
