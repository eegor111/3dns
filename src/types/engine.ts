import React from 'react';
import type { SettingSpec } from './settings';
import type { VariableDescriptor } from '../store/variableRegistry';
import type { SimulationModel } from '../store/simulationEngine';
import type { SimulationBinding } from '../store/bindingRegistry';
export type { VariableDescriptor, VariableSource } from '../store/variableRegistry';
export type { SimulationModel, ModelParameter, SimulationScenario, ScenarioEvent, EvidenceGrade } from '../store/simulationEngine';
export type { SimulationBinding, VisualChannel } from '../store/bindingRegistry';
export type { TopicTag, TopicTaggedSource, TopicDefinition, TopicHighlightedEntity, TopicSearchResult } from './topic';

/** Any icon component (lucide-react or our own SVG icons) that accepts the common icon props */
export type IconComponent = React.ComponentType<{ size?: number; color?: string; style?: React.CSSProperties; className?: string }>;

/** Sidebar tab contributed by a module to left or right activity bars */
export interface ModuleSidebarPanel {
  id: string;
  icon: IconComponent;
  label: string;
  component: React.FC;
  defaultPosition: 'left' | 'right';
  defaultOpen?: boolean;
  priority?: number;
  /** Fixed display order in activity bar (lower numbers first). Non-pinned panels default to 999. */
  order?: number;
  /** Pinned panels stay at the very top of their activity bar, above unpinned ones */
  pinned?: boolean;
}

/** Dynamic card / section contributed by a module to the unified Inspector */
export interface InspectorContribution {
  id: string;
  label?: string;
  icon?: IconComponent;
  priority?: number;
  /** Returns true if this card applies to the currently selected entity */
  predicate?: (selectedId: string | null) => boolean;
  component: React.FC<{ entityId: string }>;
  /** ID of sidebar panel or canvas this card sampler opens */
  opens?: string;
}

/**
 * Settings tab contributed by a module to the unified Settings host.
 * Prefer `settings` (data, rendered with the shared control primitives);
 * `component` is the escape hatch for UI no primitive covers. If both are given,
 * `settings` render first, then `component`.
 */
export interface ModuleSettingsSection {
  id: string;
  label: string;
  icon?: IconComponent;
  priority?: number;
  settings?: SettingSpec[];
  component?: React.FC;
}

/** Context locations where a command can be rendered or executed */
export type CommandContext = 
  | 'entity-context-menu'   // Right-click on a tree node or 3D mesh
  | 'canvas-context-menu'   // Right-click on empty canvas space
  | 'floating-toolbar'      // Floating HUD docked over 3D canvas above bottom panel
  | 'command-palette'       // Ctrl+K quick action palette
  | 'sidebar-header';       // Quick actions in panel headers

/** Executable action/command serving as universal UI dispatch catchpoint */
export interface ModuleCommand {
  id: string;
  label: string;
  icon?: IconComponent;
  category?: string;
  shortcut?: string;
  contexts?: CommandContext[];
  /** Hides the command entirely when false (e.g. show "Unsolo" only while soloed) */
  isVisible?: (context?: { entityId?: string | null }) => boolean;
  /** Renders the command greyed out when false */
  isEnabled?: (context?: { entityId?: string | null }) => boolean;
  execute: (context?: { entityId?: string | null }) => void | Promise<void>;
}

/** Center viewport canvas definition (e.g. 3D WebGL Canvas, 2D Cytoscape Graph, Slice Viewer) */
export interface ModuleCanvas {
  id: string;
  label: string;
  icon?: IconComponent;
  component: React.FC;
}

/** Bottom panel contribution (either a bare React component or structured metadata) */
export type ModuleBottomPanel = 
  | React.FC 
  | {
      id: string;
      label: string;
      icon?: IconComponent;
      component: React.FC;
    };

/**
 * Small item in the bottom status bar (VS Code style).
 * It is always on screen, so keep it cheap: subscribe to your own store fields
 * with selectors (useXStore(s => s.field)), never a bare useStore().
 */
export interface ModuleStatusBarItem {
  id: string;
  side: 'left' | 'right';
  /** Lower = closer to the outer edge of its side. Same "lower first" rule as other priority fields. */
  priority?: number;
  component: React.FC;
}

/** The unified specification for a 3DNS pluggable module */
export interface AppModule {
  id: string;
  name?: string;
  label?: string; // Backwards-compatible alias for name
  description?: string;
  icon: IconComponent;
  category?: 'core' | 'visualization' | 'analytics' | 'tools';

  // --- UI Slots ---
  /** Custom sidebar panels injected into left or right sidebars */
  sidebarPanels?: ModuleSidebarPanel[];

  /** Custom center viewports / canvases */
  canvases?: ModuleCanvas[];

  /** Bottom panel injected into the collapsible console/timeline area */
  bottomPanel?: ModuleBottomPanel;
  bottomPanels?: ModuleBottomPanel[];

  /** Controls floating directly on top of the 3D canvas above the bottom panel border */
  floatingControls?: React.FC;

  /** Custom floating menus / overlays above the canvas */
  floatingMenu?: React.FC;
  overlayComponent?: React.FC;

  /** The 3D component rendered inside the Three.js <Canvas> */
  sceneComponent?: React.FC;

  /** Small readouts in the bottom status bar (left or right side) */
  statusBarItems?: ModuleStatusBarItem[];

  /** Declares whether this module provides playable simulation/dynamics content */
  hasPlayableContent?: boolean | (() => boolean);

  /** Shared simulation variables owned and written by this module */
  variables?: VariableDescriptor[];

  /** Sourced simulation models contributed by this module */
  models?: SimulationModel[];

  /** Simulation variable bindings to 3D atlas visual channels */
  bindings?: SimulationBinding[];

  // --- Core Surface Contributions ---
  /** Dynamic cards contributed to the unified Inspector when an entity is selected */
  inspectorContributions?: InspectorContribution[];

  /** Preferences sub-panel contributed to the unified Settings modal */
  settingsSection?: ModuleSettingsSection;

  /** Registered commands for context menus, hotkeys, floating HUD, and command palette */
  commands?: ModuleCommand[];

  // --- Lifecycle Hooks ---
  /** Called once during application initialization */
  init?: () => void | Promise<void>;

  /** Called when the module is activated/enabled by the user */
  onActivate?: () => void;

  /** Called when the module is deactivated/disabled (cleanup WebGL buffers, listeners) */
  onDeactivate?: () => void;
}
