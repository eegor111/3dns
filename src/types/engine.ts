import React from 'react';
import type { SettingSpec } from './settings';
import type { VariableDescriptor } from '../store/variableRegistry';
import type { SimulationModel } from '../store/simulationEngine';
import type { SimulationBinding } from '../store/bindingRegistry';
import type { StatementSource } from '../store/statementsRegistry';
export type { VariableDescriptor, VariableSource } from '../store/variableRegistry';
export type { SimulationModel, ModelParameter, SimulationScenario, ScenarioEvent, EvidenceGrade } from '../store/simulationEngine';
export type { SimulationBinding, VisualChannel } from '../store/bindingRegistry';
export type { StatementSource, Statement, StatementHit, RelationInfo } from '../store/statementsRegistry';
export type { TopicTag, TopicTaggedSource, TopicDefinition, TopicHighlightedEntity, TopicSearchResult } from './topic';

/** Any icon component (lucide-react or our own SVG icons) that accepts the common icon props */
export type IconComponent = React.ComponentType<{ size?: number; color?: string; style?: React.CSSProperties; className?: string }>;

/** Sidebar tab contributed by an extension to left or right activity bars */
export interface ExtensionSidebarPanel {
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

/** Dynamic card / section contributed by an extension to the unified Inspector */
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
 * Settings tab contributed by an extension to the unified Settings host.
 * Prefer `settings` (data, rendered with the shared control primitives);
 * `component` is the escape hatch for UI no primitive covers. If both are given,
 * `settings` render first, then `component`.
 */
export interface ExtensionSettingsSection {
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
export interface ExtensionCommand {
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
export interface ExtensionCanvas {
  id: string;
  label: string;
  /** Short technical subtitle shown next to the canvas picker (e.g. 'Three.js R3F Engine') */
  subtitle?: string;
  icon?: IconComponent;
  /** Display & default selection order in the canvas picker (lower first) */
  order?: number;
  /** Keep mounted in a hidden container when inactive (e.g. to preserve WebGL context) */
  keepMounted?: boolean;
  component: React.FC;
}

/** Bottom panel contribution (either a bare React component or structured metadata) */
export type ExtensionBottomPanel = 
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
export interface ExtensionStatusBarItem {
  id: string;
  side: 'left' | 'right';
  /** Lower = closer to the outer edge of its side. Same "lower first" rule as other priority fields. */
  priority?: number;
  component: React.FC;
}

/** Breadcrumb entry returned by an entity metadata resolver */
export interface EntityBreadcrumb {
  id: string;
  label: string;
  bounds?: { center: [number, number, number]; radius: number };
}

/** Key-value detail row returned by an entity metadata resolver */
export interface EntityDetailRow {
  label: string;
  value: string;
  /** Shown only in dev builds when true */
  devOnly?: boolean;
}

/** Domain-agnostic metadata for any selected entity or key */
export interface EntityMetadata {
  id: string;
  label: string;
  /** Optional secondary name shown under the label (e.g. an official Latin term) */
  subtitle?: string;
  /** Optional canonical FIPAT key (e.g. TA2:3932, TNA:5068) */
  key?: string;
  bounds?: { center: [number, number, number]; radius: number };
  breadcrumbs?: EntityBreadcrumb[];
  /** Optional neighbours in the naming source's list, shown as previous / next */
  previous?: EntityBreadcrumb;
  next?: EntityBreadcrumb;
  details?: EntityDetailRow[];
}

/** What the user is looking at when an entity is resolved (lets a source pick the matching view) */
export interface EntityResolveContext {
  /** The Explorer tree currently shown, if any */
  activeTreeId?: string | null;
}

export type EntityMetadataResolver = (entityId: string, context?: EntityResolveContext) => EntityMetadata | null;

/** Node inside a hierarchy tree contributed to the Explorer */
export interface ExtensionTreeItem {
  id: string;
  label: string;
  children?: ExtensionTreeItem[];
  /** Indicates expandable children loaded asynchronously via loadChildren() */
  hasChildren?: boolean;
  loadChildren?: () => Promise<ExtensionTreeItem[]>;
  /** Optional structure/canonical key connecting this item to entities */
  key?: string;
  /** Optional exact entity/mesh ids for this item; used instead of `key` when given. */
  entityIds?: string[];
  /**
   * Optional: every entity id at or below this item, for trees whose children load lazily
   * (the Explorer can't walk children it hasn't loaded). Used for folder hover.
   */
  subtreeEntityIds?: () => string[];
  /** Optional panel destination opened when this item is activated */
  open?: { panel: string; ref: string };
  /** True for entries that are only something to read and never have a mesh (a term, a cell type) */
  textOnly?: boolean;
  /** Visual hint: 'leaf' renders italic + leaf icon, 'group' renders folder icon */
  kind?: 'group' | 'leaf';
  /** True when the item's backing data/chunk is not currently loaded */
  unloaded?: boolean;
  /** Optional tooltip hint */
  hint?: string;
  /** Optional text color token override (e.g. dev mode lock indicators) */
  color?: string;
  /** Optional trailing UI element rendered on the right edge of the row */
  trailing?: React.ReactNode;
}

/** Tree contributed by an extension to the Explorer tree switcher */
export interface ExtensionTree {
  id: string;
  label: string;
  /** Optional source group id (defaults to contributing extension id) for the primary Explorer picker */
  groupId?: string;
  /** Optional source group label (defaults to contributing extension name) for the primary Explorer picker */
  groupLabel?: string;
  /** Optional short label shown in the secondary "Arranged by" picker when a source provides multiple trees */
  arrangementLabel?: string;
  /** Static items or initial top-level nodes */
  items?: ExtensionTreeItem[];
  /** Dynamic getter for reactive trees (called on render when `useRevision` updates) */
  getItems?: () => ExtensionTreeItem[];
  /** Optional React hook returning a revision token whenever `getItems()` output changes */
  useRevision?: () => unknown;
  /** Lazy loader called on first selection in Explorer */
  load?: () => Promise<ExtensionTreeItem[]>;
  /** Display order in the Explorer tree picker (lower first) */
  order?: number;
  /** Show the header Hide All / Show All visibility toggle when this tree is active */
  supportsVisibilityAll?: boolean;
  /** Optional custom Hide All action (defaults to hiding all entityIds in the tree) */
  hideAll?: () => string[];
}

/** One hit returned by an extension search provider */
export interface ExtensionSearchResult {
  /** Stable unique ID within the provider */
  id: string;
  /** Primary display label */
  label: string;
  /** Optional secondary line (e.g. alternate name, parent group, or key) */
  subtitle?: string;
  /** Canonical key or native ID (used for deduplication and crosswalk entity lookup) */
  key?: string;
  /** Optional exact 3D entity ID(s); when omitted, Core resolves `key` via entityLinks */
  entityIds?: string[];
  /** Relevance score from the provider (0–100, higher ranks first) */
  score: number;
  /** Optional custom action on click (e.g. highlight a multi-entity group). Default: select & frame entity. */
  onSelect?: () => void;
}

/** Search provider contributed by an extension to Core's global search bar */
export interface ExtensionSearchProvider {
  id: string;
  /** Short source badge shown on results */
  label: string;
  /** Lower priority wins when two providers return the same `key` (default 0) */
  priority?: number;
  /** Optional lazy loader called once when the user first interacts with search */
  load?: () => Promise<void>;
  /** Synchronous search over currently loaded data; returns up to `limit` hits */
  search: (query: string, limit: number) => ExtensionSearchResult[];
}

/** The unified specification for a 3DNS pluggable extension */
export interface ExtensionManifest {
  id: string;
  name?: string;
  label?: string; // Backwards-compatible alias for name
  description?: string;
  icon: IconComponent;
  category?: 'core' | 'visualization' | 'analytics' | 'tools';
  /** Whether the extension starts enabled when the user has no saved preference (defaults to true) */
  defaultActive?: boolean;
  /** IDs of other extensions or capabilities this extension depends on */
  requires?: string[];

  // --- UI Slots ---
  /** Custom sidebar panels injected into left or right sidebars */
  sidebarPanels?: ExtensionSidebarPanel[];

  /** Custom hierarchy trees contributed to the Explorer */
  explorerTrees?: ExtensionTree[];

  /** Custom center viewports / canvases */
  canvases?: ExtensionCanvas[];

  /** Bottom panel injected into the collapsible console/timeline area */
  bottomPanel?: ExtensionBottomPanel;
  bottomPanels?: ExtensionBottomPanel[];

  /** Controls floating directly on top of the 3D canvas above the bottom panel border */
  floatingControls?: React.FC;

  /** Custom floating menus / overlays above the canvas */
  floatingMenu?: React.FC;
  overlayComponent?: React.FC;

  /** The 3D component rendered inside the Three.js <Canvas> */
  sceneComponent?: React.FC;

  /** Small readouts in the bottom status bar (left or right side) */
  statusBarItems?: ExtensionStatusBarItem[];

  /** Declares whether this extension provides playable simulation/dynamics content */
  hasPlayableContent?: boolean | (() => boolean);

  /** Shared simulation variables owned and written by this extension */
  variables?: VariableDescriptor[];

  /** Sourced simulation models contributed by this extension */
  models?: SimulationModel[];

  /** Simulation variable bindings to 3D atlas visual channels */
  bindings?: SimulationBinding[];

  /**
   * `statements.tsv` files this extension publishes (ADR 0016, 0018). Core registers them while the
   * extension runs and loads them only when something asks (`loadStatements()` in `@core/store`).
   */
  statements?: StatementSource[];

  // --- Core Surface Contributions ---
  /** Dynamic cards contributed to the unified Inspector when an entity is selected */
  inspectorContributions?: InspectorContribution[];

  /** Optional resolver returning display label, breadcrumbs, bounds, and details for an entity/key */
  resolveEntity?: EntityMetadataResolver;

  /**
   * Order among `resolveEntity` resolvers (lower first, default 0). The first non-null result
   * supplies the name, subtitle, and breadcrumbs; `bounds` come from the first result that has them.
   * Call `invalidateEntityMetadata()` when data the resolver depends on finishes loading.
   */
  resolveEntityPriority?: number;

  /** Preferences sub-panel(s) contributed to the unified Settings page */
  settingsSection?: ExtensionSettingsSection;
  settingsSections?: ExtensionSettingsSection[];

  /** Registered commands for context menus, hotkeys, floating HUD, and command palette */
  commands?: ExtensionCommand[];

  /** Search providers plugged into Core's top-bar search */
  searchProviders?: ExtensionSearchProvider[];

  // --- Lifecycle Hooks ---
  /** Called once during application initialization */
  init?: () => void | Promise<void>;

  /** Called when the extension is activated/enabled by the user */
  onActivate?: () => void;

  /** Called when the extension is deactivated/disabled (cleanup WebGL buffers, listeners) */
  onDeactivate?: () => void;
}
