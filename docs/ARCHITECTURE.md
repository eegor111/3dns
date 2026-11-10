# 3DNS Architecture

One-page map. How the app is built today.
Why: `VISION.md`. Decisions: `adr/`. Data: `PIPELINE.md`. Viewport ghosting/cutaway rules: `VIEWPORT_VISIBILITY.md`.
Checked against code 2026-10-16. Code wins if this disagrees.

## Shape

```
main.tsx           registers modules (only file that knows the list)
   │
App.tsx  (core)    VS Code-style shell: activity bars, sidebars, center canvas, bottom panel
   │                renders whatever active modules contribute
   ├── blackboard   shared state in core stores (selection, hover, framing)
   └── modules      self-contained features, each with private state
```

- Architecture: **microkernel** (core + extensions). ADR 0001.
- Words: **core** = shell + blackboard + registry. **Built-in extension** = ships with 3DNS, can be turned off.
  **Extension** = any feature that plugs into the core. The code still says "module" (rename planned, below).
- Extensions never import each other. They meet on the blackboard.
- Core never imports an extension. Core stays domain-agnostic.
- Enforced by `npm run lint` (`eslint-rules/module-boundaries.js`).

## Folders

| Path | What |
| :--- | :--- |
| `src/main.tsx` | boot, extension registration |
| `src/App.tsx` | shell layout, renders extension contributions |
| `src/components/` | core UI: renderer, camera controller, context menu, settings modal |
| `src/components/controls/` | shared control primitives (toggle, slider, choice, …) |
| `src/components/look/` | render pipeline, materials, contour effect |
| `src/store/` | core Zustand stores (blackboard, layout, extensions, render) |
| `src/modules/<name>/` | one extension each |
| `src/theme/` | one theme (JSON), palettes (brand colours in `3dns`), theme store, resolver |
| `src/types/` | contracts: `engine.ts` (extension manifest), `settings.ts` |
| `src/services/` | `gemini.ts` (agent LLM), `paletteService.ts` |
| `public/data/`, `public/models/` | pipeline output (see `PIPELINE.md`) |
| `.zanatomy_import/` | data pipeline |
| `eslint-rules/` | architecture lint rules |
| `docs/` | these docs |
| `.agents/rules/` | rules for AI agents working on the repo |

## Core stores

| Store | Holds |
| :--- | :--- |
| `useStore` | blackboard: selected / hovered / previewed entity, `targetBounds`, visibility, color mode |
| `layoutStore` | shell layout: sidebars, tabs, bottom panel, settings modal |
| `moduleStore` | registered + active extensions, activate / deactivate |
| `renderStore` | how meshes draw: wireframe, cutaway, diagnostics |
| `entityRegistry` | loads pre-baked `public/data/anatomy/*.json` + GLB urls (chunk rules baked at build, ADR 0006) |
| `entityLinks` | entities sharing a group key (left + right copy) select/hover together when `linkEntities` is on |
| `theme/themeStore` | active theme |

## Extensions

| Extension | Does |
| :--- | :--- |
| `explorer` | anatomy tree, visibility, solo, right-click commands |
| `inspector` | details of selected entity; other extensions add cards |
| `camera` | views, framing, lens, viewport overlays |
| `connectome` | brain graph, tracts, nerves, 2D graph view |
| `look` | render style: materials, outlines, post effects |
| `knowledge` | Inspector card: sourced summary + links out per structure; loads `structures.json` and `text/` on first use (ADR 0003) |
| `agent` | AI assistant panel (Gemini) |

## Extension contract

Source of truth: `AppModule` in `src/types/engine.ts`.
An extension exports one `AppModule` from `index.ts`. Fields ("slots") it can fill:

| Slot | Appears in |
| :--- | :--- |
| `sidebarPanels` | left / right activity bars |
| `canvases` | center viewport dropdown |
| `bottomPanels` (old: `bottomPanel`) | bottom panel tabs |
| `floatingControls` | HUD over 3D canvas |
| `statusBarItems` | bottom status bar, left / right (lower `priority` = nearer the edge); user can hide the bar |
| `sceneComponent` | inside the 3D `<Canvas>` |
| `inspectorContributions` | Inspector cards |
| `commands` | right-click menu (other contexts declared, not rendered yet) |
| `settingsSection` | Settings window tab (data via `SettingSpec`) |
| `onActivate` / `onDeactivate` | lifecycle |

### Inspector card contract

An extension with knowledge about structures contributes an Inspector card (`inspectorContributions` in `AppModule`). The Inspector acts as a sampler across all active extensions for the current selection:

- **Visibility:** A card only renders when it has relevant data for the selected entity (via `predicate(entityId)`). If there is no data, the card is omitted entirely.
- **Header & Navigation (`opens`):** The card title links to its full home panel or canvas (e.g. `'connectome'`, `'circuits-2d'`). A footer link ("Open in {Label} →") provides an explicit call to action to jump to that view.
- **Collapsible:** Card headers have a collapse toggle; collapsed card IDs persist in `layoutStore`.
- **Row budget:** Cards are samplers, strictly budgeted to 3–5 representative rows, followed by a "+N more" link pointing to the extension's panel or canvas.
- **Interaction:**
  - **Hover:** Uses the shared core hover action (`hoverEntity(id)`). Highlights the mesh in 3D immediately; after pointer rest (`hoverRestMs`), activates x-ray isolate preview without flicker.
  - **Click:** Selects the entity in the application (`setSelectedNodeId`).

Declared, not rendered by anything yet: `floatingMenu`, `overlayComponent`, `init`,
command contexts other than `entity-context-menu`.

## Extension rules

1. State in own store: `src/modules/<name>/<name>Store.ts`.
2. No imports from other extensions. Coordinate via blackboard.
3. Core uses generic names (`entityId`, `targetBounds`), never biological ones.
4. `sceneComponent` shares the canvas; never assumes it owns it.
5. Free what you allocate in `onDeactivate`.

## Planned (not in code yet)

- **Code rename:** docs say "extension", code still says "module": `AppModule` → `ExtensionManifest`,
  `src/modules/` → `src/extensions/`, `moduleStore` → `extensionStore`, slots → one `contributes` field.
- **Properties + commands + registry:** one door for UI, agent, console. ADR 0002.
  Draft types: vault `tech/Extension API.md`.
- **Highlight layer:** extensions add marks (entities + emphasis + source); core renderer
  resolves all marks once, using Visual Encoding levels. Animation in render loop, not store.
- **Workbench:** resources (things with ids), views (sidebar lists), editors (center panes per
  resource type), workspaces (modes, e.g. explore), presets (property snapshots),
  scripts (command lists). Vault `design/Workbench.md`.
- **Collection providers:** extensions provide collections (JSON or function → items with
  `id`, `label`, `icon`, `children`); views render them generically. Anatomy becomes a dataset
  extension, not core.
- **Order:** registry → commands / properties → highlight layer → resources + collection
  providers + editors →
  presets / scripts → workspaces.

## Known debt (observed, not all verified)

- **Core loads anatomy data** (`store/entityRegistry.ts` globs `public/data/anatomy/*.json`);
  Explorer reads that one tree. Breaks "core is data-agnostic". Fix: collection providers.

- Two bottom panel fields (`bottomPanel`, `bottomPanels`).
- Blackboard (`useStore`) holds domain names (`nervous`, `Gender`, `ChunkMode`) and
  layout-looking fields that also exist in `layoutStore`. Check before moving.
- Gender toggle in top bar: placeholder, does nothing.
- `src/components/panels/` empty.
