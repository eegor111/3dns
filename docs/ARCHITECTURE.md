# 3DNS Architecture

The map: what is true now, and what is decided but not built. **Read this first.**
Why: `VISION.md`. History of decisions: `adr/` (only for "why"). Data: `PIPELINE.md`.
Viewport ghosting/cutaway rules: `VIEWPORT_VISIBILITY.md`.
Edited freely; rewritten when an ADR lands. Checked against code 2026-11-11. Code wins if this disagrees.

## Shape

```
main.tsx           registers extensions (only file that knows the list)
   │
App.tsx  (core)    VS Code-style shell: activity bars, sidebars, center canvas (splittable), bottom panel
   │                renders whatever active extensions contribute
   ├── blackboard   shared state in core stores (selection, hover, framing, time)
   ├── engine       clock, variables, models, bindings (core, domain-blind)
   └── extensions   self-contained features, each with private state
```

- Architecture: **microkernel** (core + extensions). ADR 0001.
- Extensions never import each other; they meet on the blackboard. Core never imports an extension.
  Enforced by `npm run lint` (`eslint-rules/extension-boundaries.js`).
- Extensions are named after their dataset: openstax extension, wiki extension, zanatomy extension, enigma extension.

## Target shape (decided, not built)

Decided in ADRs 0011–0014. Not in code yet.

```
core          contracts: keys, selection, hover, card shape, tree shape, time; dependency resolver
capabilities  toggleable abilities others require: simulation engine, 3D canvas, graph view
sources       one per source (book, wiki, dataset, published model): content or math
panels        Explorer, Inspector, Reader, transport: render the core contracts; can be turned off
```

- **Keys are the spine** (0011). `structures.json` is mine; any source can add keys (nuclei, receptors).
  Meshes attach to keys; Z-Anatomy is one mesh provider. External IDs (UBERON, FMA, TA2, Wikidata) are
  columns, never the key. Superset key always exists; sided keys (`x.left`, `x.right`) only where sides differ.
- **Key list ≠ tree.** The key list is flat and hidden. Trees nest keys; the Explorer shows one tree at a
  time (full anatomy, simple, a textbook's contents, a loop). Trees choose depth.
- **One extension = one source** (0012). It can give: Inspector card (required), Explorer tree (optional),
  Reader panel with the full article or lesson (optional, new slot). "Knowledge", "circuits",
  "connectome" are things sources feed, not extensions.
- **Main canvas is for looking** (3D, graphs, traces). Reading lives in side panels.
- **`requires`** (0013): extensions declare what they need; turning a capability off turns off what
  depends on it. One switch turns off all dynamics on a weak laptop.
- **Math lives in source extensions** (e.g. HumMod), never in the engine. No math → engine idle,
  transport hidden.
- **Lessons are two files:** static lesson, and a separate lesson → dynamics link file.
- **Five reference kinds** (0014): structure keys (`structures.json`), substance keys (`substances.json`), receptor/gene keys
  (later), time in seconds, SI/UCUM units. Facts combine freely through them; combined models are labelled.
- **Lists are built by scripts; corrections are overrides with a reason** (0014, 0005). Anyone can regenerate them.

## Folders

| Path | What |
| :--- | :--- |
| `src/main.tsx` | boot, extension registration |
| `src/App.tsx` | shell layout, renders extension contributions |
| `src/components/` | core UI: renderer, camera controller, context menu, transport bar, topic search, flag dialog, settings |
| `src/components/controls/` | shared control primitives (toggle, slider, choice, nav cluster, …) |
| `src/components/look/` | render pipeline, materials, contour effect |
| `src/store/` | core stores and registries (below) |
| `src/extensions/<name>/` | one extension each |
| `src/theme/` | theme (JSON), palettes, theme store, resolver |
| `src/types/` | contracts: `engine.ts` (extension manifest), `settings.ts`, `topic.ts`, `flag.ts` |
| `src/services/` | `gemini.ts` (agent LLM), `paletteService.ts` |
| `public/data/`, `public/models/` | pipeline output (see `PIPELINE.md`) |
| `.zanatomy_import/` | data pipeline |
| `eslint-rules/` | architecture lint rules |

## Core stores and registries

| File | Holds |
| :--- | :--- |
| `useStore` | blackboard: selected / hovered / previewed entity, `targetBounds`, visibility, color mode; shared `hoverEntity()`; time (transport state, current time, speed, fixed timestep) and the clock loop |
| `layoutStore` | shell layout: sidebars, tabs, bottom panel, canvas splits, settings modal, transient `openPanel(panelId, ref)` navigation |
| `extensionStore` | registered + active extensions (`main.tsx` calls `registerExtension(manifest)` or `(manifest, false)` to start disabled); on activate also registers their variables, models, bindings |
| `renderStore` | how meshes draw: wireframe, cutaway, diagnostics |
| `entityRegistry` | loads `public/data/anatomy/*.json` + GLB urls |
| `entityLinks` | left + right copies select/hover together when `linkEntities` is on |
| `simulationEngine` | runs registered models in fixed order, fixed timestep; scenarios (start values + events); seek = replay from 0 |
| `variableRegistry` | shared simulation numbers (id, unit, range, source); one writer each; values live outside React, UI gets ~10 Hz snapshots |
| `bindingRegistry` | variable → entity → visual channel (brightness); applied per frame in `EntityRenderer` |
| `topicRegistry` | topic IDs (`wikidata:Q…`, `mesh:D…`), normalised so sources tagged alike meet |
| `flagRegistry` | "this looks wrong" flags on content, exportable for review |
| `bind.ts` | connects a store field to a settings control |
| `theme/themeStore` | active theme |

## Extensions today (code)

| Extension | Does | Fits the target as |
| :--- | :--- | :--- |
| `explorer` | anatomy tree, visibility, solo, right-click commands | panel |
| `inspector` | details of selection; hosts cards | panel |
| `camera` | views, framing, lens, overlays | capability (part of 3D) |
| `look` | render style: materials, outlines, post effects | capability (part of 3D) |
| `connectome` | ENIGMA brain graph, tracts, nerves, 2D graph | enigma extension (+ others, to split by dataset) |
| `knowledge` | Wikipedia summaries + links per structure | wiki extension |
| `openstax` | OpenStax A&P 2e TOC tree + reader panel | openstax extension |
| `agent` | AI assistant panel (Gemini) | panel |

_No math or simulation extensions are loaded right now; the core engine stays idle and the transport hides._

## Extension contract (code)

Source of truth: `ExtensionManifest` in `src/types/engine.ts`. Slots:

| Slot | Appears in |
| :--- | :--- |
| `sidebarPanels` (`order`, `pinned`) | left / right activity bars |
| `explorerTrees` (`order`) | Explorer panel tree picker |
| `canvases` | center canvas dropdown (any canvas in any split) |
| `bottomPanels` (old: `bottomPanel`) | bottom panel tabs |
| `floatingControls` | HUD over 3D canvas |
| `statusBarItems` | status bar, left / right |
| `sceneComponent` | inside the 3D `<Canvas>` |
| `inspectorContributions` (`predicate`, `opens`) | Inspector cards |
| `commands` | right-click menu (other contexts declared, not rendered) |
| `settingsSection` | Settings window tab |
| `variables`, `models`, `bindings` | simulation engine (registered on activate, removed on deactivate) |
| `hasPlayableContent` | shows the transport bar |
| `onActivate` / `onDeactivate` | lifecycle |

Declared, not rendered: `floatingMenu`, `overlayComponent`, `init`, and `commands` with the contexts `canvas-context-menu`, `floating-toolbar`, `command-palette`, `sidebar-header`.
Not yet in the contract (0012, 0013): reader panel slot, `requires`.

### Inspector card contract

- Shows only when it has data for the selection (`predicate`).
- Title and footer link open its home panel or canvas (`opens`).
- 3–5 rows, then "+N more".
- Collapsible; collapsed ids persist in `layoutStore`.
- Row hover: shared `hoverEntity(id)` (highlight at once, x-ray after `hoverRestMs`). Row click: select.

## Extension rules

1. State in own store: `src/extensions/<name>/<name>Store.ts`.
2. No imports from other extensions. Coordinate via blackboard.
3. Core uses generic names (`entityId`, `targetBounds`), never biological ones.
4. `sceneComponent` shares the canvas; never assumes it owns it.
5. Free what you allocate (object URLs, sockets, intervals, GPU buffers) in `onDeactivate`.
6. One extension = one source (0012). Every piece of content traceable to that source.

## Planned (older plans, still valid)

- **Manifest slots:** fold top-level slots into one `contributes` field on `ExtensionManifest`.
- **Properties + commands + registry:** one door for UI, agent, console. ADR 0002.
- **Highlight layer (marks):** extensions add marks; core renderer resolves them once.
- **Shared canvases** (ADR 0007 §5): extract a reusable 2D graph canvas for connectome and future loop views.

## Known debt (observed)

- **Core loads anatomy data** (`entityRegistry.ts`); keys are born from Z-Anatomy meshes. Blocks 0011, 0013.
- Two bottom panel fields (`bottomPanel`, `bottomPanels`).
- `structure_overrides.json` entries have no reason / evidence yet (0014 rule 6).
- Blackboard (`useStore`) holds domain names (`nervous`, `ChunkMode`) and layout-looking fields.
