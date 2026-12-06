# Notes every agent should know

Last checked 2026-12-02. Fix anything that is no longer true.

## Working with the maintainer
- Rules live in `.agents/rules/3dns.md`. In short: one step at a time, confirm before substantial
  changes, no git commands (the maintainer commits), never run the browser version, short answers.
- Docs in `C:\repos\vault\3dns_docs` are loose idea dumps; `docs/` in the repo is firmer. Neither
  is a decision; the maintainer's latest message is.

## Environment
- The repo is on Windows (`C:\repos\3dns`); `node_modules` was installed there.
- **Don't run `npm install` from a Linux sandbox:** npm swaps Windows build tools (Vite, Rollup,
  esbuild binaries) for Linux ones. Edit `package.json` / lock only; the maintainer runs
  `npm install` on Windows. A running dev server can leave a half-updated package behind
  (happened to Vite); rerunning `npm install` with the server stopped fixes it.
- Checks that work from Linux: `node node_modules/typescript/bin/tsc -p tsconfig.app.json --noEmit`
  and `node node_modules/eslint/bin/eslint.js <paths>` (lint touched files only: `src/store/useStore.ts`, `EntityRenderer.tsx`,
  `CameraScene.tsx`, `explorerActions.ts`, `themeResolver.ts` have older lint errors).
- Python pipeline runs from one root `.venv/` (`pipeline/requirements.txt`: `rich`, `python-dotenv`).
  Main agnostic runner: `npm run pipeline` (`pipeline/run.py`); regenerate all docs/methods:
  `npm run docs:methods` (`pipeline/methods.py --all`). Legacy `.zanatomy_import/` has been
  archived to `archive/2026-11-24-legacy-import/`.
- Copying a file to the device twice from the same staged path can write the older content; use a
  new staged file name for each version, then check the size on the device.

## Data and keys
- Structure keys: ALL 7 dataset bundles (`fipat`, `zanatomy`, `wikidata`, `wikipedia`, `openstax`,
  `enigma`, `yeo`) are anchored onto canonical FIPAT keys: `TNA:<uid>` (IFAA TAH UID) for nervous
  system + sense organs and `TA2:<id>` for the rest of the body (plus `.l`/`.r` sides), backed by
  `public/data/fipat/{ta2_tree.json, tna_tree.json, aliases.json}`. Legacy `S000001`… key files
  were archived to `archive/2026-11-25-legacy-keys/`.
- Every matched Z-Anatomy node's `structure` field holds its unsided canonical FIPAT key (`TNA:`/`TA2:`)
  plus `side: "left"|"right"`. `bundles/zanatomy/scripts/main.py` now runs `map_nodes.py` directly.
- One bundle per dataset in `bundles/<name>/`; all 7 bundles now have `DATASET.md` matching
  `docs/BUNDLES.md`. `enigma` and `yeo` are fully decoupled from Z-Anatomy and from each other
  (both resolve 3D meshes dynamically at runtime via Core's `getEntityIdsByStructure`).
- Docs in the app come from `npm run docs:methods` (`pipeline/methods.py --all`; reads each bundle's
  scripts, `inputs/`, `reports/`, `DATASET.md`). Run it **after** a commit: GitHub line links use
  the checked-out commit.
- **Native IDs + Core crosswalk (ADR 0020, decided 2026-12-02):** new dataset/ontology bundles (`fma`,
  `uberon`, future sources) keep their native IDs (`FMA:`, `UBERON:`, `TA2:`, `TNA:`, `wikidata:`, or
  own prefix like `yeo7:`) in trees and `statements`—never pre-translate statements onto FIPAT keys.
  `.l` and `.r` are first-class sided keys across schemes (`TNA:….l` = `UBERON:….l` = dedicated left
  `FMA:…` ID, with fallback to the unsided base key for shared general facts). Bundles only publish the
  passports their own source knows; `pipeline/` compiles them into one Core crosswalk (`exact` matches
  chained, `close`/`broader`/`narrower` kept separate).
- Old data before the key switches: `archive/2026-11-17-before-keys/`, `archive/2026-11-25-legacy-keys/`.

## Code patterns that bit us
- Zustand selectors must return stable values. `useStore(s => s.getX(id))` that filters or builds an
  object makes React re-render forever ("Maximum update depth exceeded"). Select the raw field,
  derive with `useMemo`.
- Extensions live outside `src/` under `extensions/capabilities/` (`threejs`, `agent`) and `extensions/datasets/` (one per source: `fipat`, `zanatomy`, `enigma`, `yeo`, `openstax`, `wikipedia`, `wikidata`), auto-discovered by `src/main.tsx`, and import Core only through `@core/types`, `@core/store`, `@core/ui`. Explorer & Inspector live in `src/components/` as dataset-agnostic core hosts; Core has zero Three.js imports and zero anatomy data globs.
- **Model sources declare, viewers follow** (2026-11-28): a mesh dataset calls `registerEntitySource({ id, groups, files, inactiveIds, vertexColors, entitySurfaces })` and `updateEntitySource(id, patch)` when its controls change (`src/store/entityRegistry.ts`). The viewer and Explorer know nothing of the source's own concepts (systems, fidelity, chunks). Z-Anatomy's chunk fields live on its own `ZAnatomyNode`, not on core's `EntityNode`.
- **Panels:** wrap content in `PanelShell` (`title`, `settingsId`, `actions`, `toolbar`, `layout`) and use `Tabs` for sub-tabs; never hand-build the header (`@core/ui`). Explorer and OpenStax still have custom headers.
- **`requires` works** (2026-11-28): on a manifest it stops/restarts the extension with its requirements (`resolveRunning` in `extensionStore`); on any `SettingSpec` (or group) it greys the control with "Needs X" (`SettingsList`).
- **Corrections are data with a reason:** Z-Anatomy display fixes (iris colour, eye surfaces) live in `bundles/zanatomy/inputs/palette.overrides.json` (moved 2026-12-06, imported at build time); code only knows the kinds of correction.
- Extensions never import each other; they meet on canonical FIPAT keys and the core stores.

## Open questions (the maintainer's to decide)
- Human Connectome Project data terms for the published ENIGMA graph (see `bundles/enigma/DATASET.md`).
- Wikipedia extension redesign: pull relevant body sections into Inspector + dedicated reader window instead of lead-only extracts.
