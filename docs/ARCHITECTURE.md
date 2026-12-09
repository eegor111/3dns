# 3DNS Architecture

The map: what is true now, and what is decided but not built. **Read this first.**
Why: `VISION.md`. History of decisions: `adr/` (only for "why"). Datasets & pipeline: `BUNDLES.md`, `PIPELINE.md`.
Viewport ghosting/cutaway rules: `VIEWPORT_VISIBILITY.md`.
Edited freely; rewritten when an ADR lands. Checked against code 2026-11-29. Code wins if this disagrees.

## Shape

```
src/main.tsx            auto-discovers extensions/{capabilities,datasets}/*/index.ts
   │                    orders by `requires`, registers manifests
src/App.tsx  (core)     VS Code-style shell: activity bars, sidebars, splittable canvas, bottom panel
   │                    hosts Explorer, Inspector, Settings, Docs; renders active extension slots
   ├── @core/types      public TypeScript contracts (zero runtime / React)
   ├── @core/store      blackboard, entity & simulation registries, persistence helpers
   ├── @core/ui         shared controls, PanelShell, Tabs, SettingsList, FlagButton, icons
   └── extensions/      isolated capabilities & dataset extensions (never import each other)
```

- **Microkernel** (core + extensions, ADR 0001). Core (`src/`) has zero Three.js imports and zero dataset/anatomy imports.
- **Strict boundaries:** Core never imports `extensions/`. Extensions never import each other or private `src/` paths—only `@core/types`, `@core/store`, and `@core/ui`. Enforced by `npm run lint` (`eslint-rules/extension-boundaries.js`).
- **Two extension folders:** `extensions/capabilities/<name>/` (viewports, tools) and `extensions/datasets/<name>/` (one per public source, ADR 0012).
- **`requires` cascade** (ADR 0013): turning off a capability stops extensions that require it (preserving their own on/off switch) and greys out settings with `requires` (`SettingsList`).
- **Model sources declare, viewers follow:** a 3D dataset calls `registerEntitySource` (`entityRegistry.ts`) with its hierarchy, active GLB files, inactive IDs, vertex color table, and surface hints. Viewers and Explorer know nothing of body systems, chunks, or fidelity levels.
- **Keys today:** all 7 dataset bundles meet on canonical FIPAT structure keys (`TNA:<uid>`, `TA2:<id>`, optional `.l`/`.r` sides) and resolve 3D meshes dynamically at runtime via `getEntityIdsByStructure`.

## Target shape (decided, not built)

Decided in ADRs 0014–0020 (plus remaining pieces of 0002, 0007, 0012).

- **Native IDs + Core crosswalk** (0015, 0020): every bundle keeps the native IDs its source uses (`TA2:`, `TNA:`, `FMA:`, `UBERON:`, `wikidata:`, or its own prefix like `yeo7:`), with `.l` and `.r` as first-class sided keys (`TNA:….l` = `UBERON:….l` = dedicated left `FMA:…` ID, falling back to the unsided base key for shared general facts). Bundles publish only the cross-references ("passports") their own source knows; `pipeline/` compiles them into one Core crosswalk (`public/data/crosswalk/`), chaining **only `exact` matches** into shared identity clusters so any ID resolves across all active extensions at runtime without build-time translation. `pipeline/run.py` derives build order from each bundle's `DATASET.md` `Requires`.
- **Statements and qualifiers** (0016, 0018): bundles with relationships (`enigma`, `yeo`, FIPAT trees, future ontologies/atlases) publish a tabular `statements` file (`subject · predicate · object` + qualifiers + source, in Wikibase / Biolink KGX / SSSOM spirit) using shared OBO Relation Ontology verb IDs (`relations`) in Core.
  - Optional qualifiers (`direction` `+`/`−`, `aspect`, `via`, `context`, `timescale`, `knowledge_level`) carry physiological context so wiring can grow into signed feedback loops (BEL / GO-CAM style).
  - Raw measurements (weights, shares, study/subject counts) stay unscaled and separate from evidence grades (`ungraded` until graded by an established framework).
  - Ontology definitions, statistical associations, and causal findings stay visibly distinct; **only 1-hop sourced statements** are stored (never baked multi-hop inferences).
  - Untyped tree parenting is `"under (unspecified)"`; roll-ups and mesh fallback walk only `"part of"`.
  - Control loops are cycles in directed dataset statements, never hand-built.
- **Reference kinds** (0014): structures, substances (`substances.json`), receptors/genes (later), time in seconds, SI/UCUM units, plus relation IDs (0016). Verbs: `public/data/relations/relations.json` (built 2026-12-06 by `pipeline/relations.py`): every verb any `statements.tsv` uses, with Relation Ontology label, plain two-way wording, group, and a passport to the nearest shared verb for source-only verbs. No app code reads it yet.
- **Planned Core contracts:**
  - **In-app & self-describing Docs (`Overview · Science · Technical`):** reorganise `DocsPage` tabs by reader instead of `Dataset / Methods`; expose each dataset's structured Monument from `public/data/docs/index.json` as a reusable overview object for cards, Docs, and Settings; extend `pipeline/methods.py` to generate output schemas, counts, and sample rows; add a **Capabilities** Docs group backed by `extensions/capabilities/<name>/DOCS.md`.
  - **Dictionary vs structure (0017, 0020):** FIPAT is the dictionary (official IDs + global English/Latin switch; `kind: "term"` entries are first-class keys); ontologies (FMA first, UBERON second, keeping their native `FMA:` / `UBERON:` IDs resolved via Core's crosswalk) give structure without merging sources—Explorer adds an "Arranged by" switch (`Parts / Branches / Tributaries`), `is a` kinds become a filter, Inspector gets per-arrangement breadcrumbs and two-way supply/web relations, and disagreements show as marks.
  - **Visual layers / marks:** unified entity color/opacity/highlight requests (folding static highlights and simulation bindings together).
  - **Overlays as data:** 3D points/curves/labels declared as data so dataset extensions (e.g. `enigma`, future nuclei atlases) need no Three.js code.
  - **Named views:** camera presets declared by model sources rather than hardcoded in `threejs`.
  - **Reader panel slot** (0012), **shared 2D graph canvas** (0007), and **properties + commands registry** (0002).

## Folders

| Path | What |
| :--- | :--- |
| `src/main.tsx` | boot, `import.meta.glob` extension discovery |
| `src/App.tsx` | shell layout, hosts Core panels + active extension contributions |
| `src/core/` | public `@core/{types,store,ui}` barrels + `discoverExtensions.ts` |
| `src/components/` | core hosts: `explorer/`, `inspector/`, `settings/`, `docs/`, `panels/` (`PanelShell`), `controls/`, `page/`, context menu, transport, status bar, topic search, flag dialog |
| `src/store/` | core blackboard and domain-blind registries (below) |
| `src/theme/` | theme JSON, palettes, theme store, CSS token resolver |
| `src/types/` | `engine.ts` (`ExtensionManifest`), `settings.ts`, `topic.ts`, `flag.ts` |
| `extensions/capabilities/<name>/` | domain-blind capabilities (`threejs`, `agent`) |
| `extensions/datasets/<name>/` | one app extension per source (`fipat`, `zanatomy`, `wikidata`, `wikipedia`, `openstax`, `enigma`, `yeo`) |
| `bundles/<name>/` | offline dataset bundle: `DATASET.md`, `scripts/`, `inputs/`, `maps/`, `reports/` (see `BUNDLES.md`) |
| `pipeline/` | agnostic bundle runner (`run.py`), self-documenting methods generator (`methods.py`), shared HTTP/UI helpers |
| `public/data/`, `public/models/` | generated runtime data, `methods.json` per bundle, compressed GLBs |
| `eslint-rules/` | `extension-boundaries.js` + theme raw-color lint rule |

## Core stores and registries

| File | Holds |
| :--- | :--- |
| `useStore` | blackboard: `selectedNodeId`, `hoveredNodeId`, `previewNodeId`, `markedEntityIds`, `hiddenNodeIds`, `linkEntities`, `targetBounds`, `entityBounds`; shared `hoverEntity()`; transport clock (`currentTime`, `speed`, `fixedTimestep`) |
| `layoutStore` | shell layout: sidebars, tabs, bottom panel, canvas splits, Settings & Docs pages, `openPanel(panelId, ref)` |
| `uiStateStore` | auto-persisted UI preference bag (`usePersistedState` for sub-tabs, collapsed sections, filters) |
| `extensionStore` | registered + user-toggled extensions; `resolveRunning` cascades `requires`; starts/stops variables, models, bindings, statement sources |
| `entityRegistry` | domain-blind model/hierarchy sources (`registerEntitySource`, `updateEntitySource`); active GLB files, inactive IDs, vertex color tables, surface hints |
| `entityLinks` | maps canonical structure keys (incl. `.l`/`.r`) to entity IDs (`getEntityIdsByStructure`) and pairs bilateral meshes (`getLinkedEntityIds`) |
| `entityMeta` | resolves display label, key, bounds, and breadcrumbs across active extensions (`resolveEntity` → `explorerTrees` → fallback) |
| `entityTransforms` | outside-React 60 fps pivot rotations applied per frame by viewport renderers |
| `simulationEngine` | runs registered math models in fixed order and fixed timestep; scenarios; seek = replay from 0 |
| `variableRegistry` | shared simulation numbers (id, unit, range, source); values live outside React (~10 Hz UI snapshots) |
| `bindingRegistry` | variable → structure/entity → visual channel; `getBindingsForEntity(id)` also matches entities inside a bound group. Bound meshes keep their binding when hovered/selected and show it as a binding-driven outline (threejs), and the Inspector adds a live card per extension owning a binding on the selection (`SimBindingsCard`; optional `description` on bindings and variables) |
| `statementsRegistry` | sourced 1-hop statements from running extensions' `statements.tsv` (read by header) + Core verb list (`relations.json`); fetched only on `loadStatements()`; `getStatementsAbout(id)` resolves exact crosswalk equivalents and returns rows from both ends with plain wording. Dev console: `__statements` |
| `topicRegistry` | normalized topic IDs (`wikidata:Q…`, `mesh:D…`) across sources |
| `flagRegistry` | local "this looks wrong" content flags, exportable for review (ADR 0010) |
| `bind.ts` | connects store fields to declarative `SettingSpec` controls |
| `components/docs/docsStore` | lazy-loads `public/data/docs/index.json` and `<bundle>/methods.json` for `DocsPage` |
| `theme/themeStore` | active theme and token overrides |

## Extensions today (code)

Core hosts **Explorer**, **Inspector**, **Settings**, and **Docs** directly. Everything else is an extension:

| Extension | Folder | Contributes |
| :--- | :--- | :--- |
| `threejs` | `capabilities/threejs` | 3D R3F `<Canvas>`, `EntityRenderer`, camera/cutaway/look controls, Three.js sidebar panel & settings |
| `agent` | `capabilities/agent` | Gemini assistant sidebar panel & settings |
| `fipat` | `datasets/fipat` | TNA & TA2 Explorer trees, `resolveEntity`, FIPAT terminology Inspector card, filter settings |
| `zanatomy` | `datasets/zanatomy` | 3D anatomy entity source (GLBs + chunks + tissue palettes), Explorer tree, `resolveEntity`, eye-tracker scene, panel & settings |
| `wikidata` | `datasets/wikidata` | alphabetical Explorer list, Wikidata descriptions & anatomy IDs Inspector card |
| `wikipedia` | `datasets/wikipedia` | alphabetical Explorer list, Wikipedia summary Inspector card (with parent-group fallback) |
| `openstax` | `datasets/openstax` | OpenStax A&P 2e TOC tree, chapter reader sidebar panel, Inspector snippet card |
| `enigma` | `datasets/enigma` | 82-region Explorer list, ENIGMA panel, 3D network overlay (`EnigmaScene`), Inspector card, settings |
| `yeo` | `datasets/yeo` | 7-network Explorer tree, Yeo panel (network highlight via `markedEntityIds`), Inspector card |

_No math or simulation extensions are loaded right now; the core engine stays idle and the transport bar hides._

## Extension contract (code)

Source of truth: `ExtensionManifest` in `src/types/engine.ts` (`@core/types`).

| Slot | Appears in |
| :--- | :--- |
| `requires` | dependency order + cascade stop/restart (`extensionStore`) |
| `sidebarPanels` (`order`, `pinned`) | left / right activity bars |
| `explorerTrees` (`order`, `load`, `getItems`, `useRevision`) | Explorer tree switcher |
| `canvases` (`order`, `keepMounted`) | center canvas dropdown (any canvas in any split) |
| `bottomPanels` (legacy alias: `bottomPanel`) | bottom panel tabs |
| `floatingControls` | HUD over 3D canvas |
| `statusBarItems` | status bar, left / right |
| `sceneComponent` | inside `threejs` `<Canvas>` |
| `inspectorContributions` (`predicate`, `opens`, `priority`) | Inspector cards |
| `resolveEntity` (+ `resolveEntityPriority`) | Inspector header title, subtitle, breadcrumbs, bounds. All resolvers run; the lowest priority names the entity, bounds come from the first that has them. FIPAT (-10) names; Z-Anatomy supplies mesh bounds. Call `invalidateEntityMetadata()` after async loads |
| `commands` | right-click entity context menu (other contexts declared, not rendered yet) |
| `settingsSection` / `settingsSections` | Settings page (`SettingSpec[]` + optional `requires`) |
| `variables`, `models`, `bindings`, `hasPlayableContent` | simulation engine & transport bar |
| `statements` (`[{ url }]`) | Core statements index (`fma`, `uberon` declare theirs). No core UI: Inspector stays one card per dataset; a unified cross-source "Relations" view is undecided (`ConnectionsCard.tsx` parked, unmounted) |
| `onActivate` / `onDeactivate` | lifecycle |

Declared, not rendered yet: `floatingMenu`, `overlayComponent`, `init`, and `commands` contexts `canvas-context-menu`, `floating-toolbar`, `command-palette`, `sidebar-header`.

### UI & store rules for extensions

1. Own store in `extensions/<group>/<name>/<name>Store.ts`; lazy-load dataset JSON on activate or first tree/card use, never at boot.
2. Wrap sidebar panels in `PanelShell` and sub-tabs in `Tabs` (`@core/ui`); Explorer and OpenStax still have custom headers.
3. Zustand selectors must return stable references (never `.filter()` or fresh objects inside a selector; derive with `useMemo`).
4. Inspector cards hide when empty (`predicate`), link to their panel (`opens`), use shared `hoverEntity(id)` on row hover, and select on click.
5. Free allocations and registrations in `onDeactivate`.

## Known debt (observed)

- `threejs` still hardcodes human-body coordinates (initial camera, double-click reset, 2.1 m room) instead of framing `entityBounds`.
- `EntityRenderer.tsx` (~1,500 lines) mixes concerns, and Explorer hover isolate walks every mesh of every loaded GLB on enter/leave.
- `enigma` renders 3D nodes/tubes via its own Three.js `EnigmaScene` until a data-only overlay contract exists.
- `public/data/anatomy/palette.overrides.json` has not moved into `bundles/zanatomy/inputs/` yet, and `context_tissue_override` entries are not applied.
- Duplicate singular/plural fields on `ExtensionManifest` (`bottomPanel` / `bottomPanels`, `settingsSection` / `settingsSections`).
