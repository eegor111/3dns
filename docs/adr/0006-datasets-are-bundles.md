# 0006. Datasets are bundles; pre-production is split from the live app

Date: 2026-11-07

## Context

- **`.zanatomy_import/` mixes five datasets** with shared tools: Z-Anatomy (Blender import),
  the ENIGMA connectome, tract curves, nerve paths, Wikipedia/Wikidata text. Circuits are
  hand-written and have no script.
- **Z-Anatomy specifics sit in core:** `entityRegistry.ts` globs the anatomy JSON and applies
  `chunk_rules.json` in the browser. The blackboard holds `chunkMode` and a "nervous" default.
  Core settings list body systems, palettes and "select left and right together".
- **Licences differ per dataset,** and Z-Anatomy has non-commercial parts (ADR 0004).
- **Wanted:** separate web, desktop and dev builds; swapping or adding models (BodyParts3D, a
  university's licensed model); contributors who work on one dataset without the rest.
- **Two places already mix tiers:** chunk rules run at runtime, and the chunk editor saves the
  generated anatomy JSON, which the next import overwrites.

## Decision

1. **A dataset is a bundle:** the scripts that rebuild it, its hand-made inputs (overrides,
   region maps, rules, review status), a manifest, and its app extension (ADR 0007). The
   manifest declares identity, licence, sources and how to fetch them (raw sources are not
   redistributed unless their licence allows), `requires` (e.g. nerves need Z-Anatomy meshes),
   toolchain (Blender, Node, Python; heavy ones optional), outputs. When a source updates, you
   rerun that bundle only. The structure hub (`structures.json`, ADR 0003) and shared tools
   (`wiki_client`, console UI, the ADR 0005 generator) belong to no bundle.
2. **A model package is the dataset kind that has meshes:** GLB files, mesh name → structure key,
   units and alignment, plus optional declarations: detail levels, palettes, left/right pairing,
   parts list, trees (full, simplified). Core draws controls from the declarations: no pairs
   declared, no "select both sides" toggle.
3. **Two contracts:**
   - **data contract:** the final files and their schemas, between the build and the app;
   - **view contract:** the shapes a canvas accepts, between an extension and a canvas (ADR 0007).
     The extension may transform in between (the connectome's density cutoff).
4. **Three tiers, split at the data contract:**

   | Tier | Contains | Writes |
   | :--- | :--- | :--- |
   | Pre-production (repo, offline) | sources, build scripts, hand-made inputs, reports, docs generator | outputs |
   | Dev build | the live app + editors: chunk editor, review UI, coverage view, diagnostics | **hand-made inputs only** |
   | Live builds (web, desktop) | contract files, extensions, canvases | nothing |

   Web ships core detail only, desktop core + detail; a variant without non-commercial parts is
   a packaging choice. Data flows down; interaction flows back through the blackboard and
   extension actions. Editors never write generated files (ADR 0003 rule 6). No secrets in
   public bundles: a real API key would mean a server proxy or desktop/dev only.
5. **Staged, not abstracted up front:**
   1. document the contracts;
   2. make Z-Anatomy the first bundle when a refactor touches it anyway (simplified tree,
      build split, chunk-rules fix);
   3. generalise when a second model or dataset arrives, from what actually differs.
   Regrouping the folders by dataset is cheap and can happen any time.

Rejected options:
- **A general dataset framework now.** One model to learn from; it would be guesses shaped like
  Z-Anatomy.
- **Keep the hardcoding in core.** Blocks model swaps, per-bundle licences and separate builds.

## Consequences

- Easier: updating one source, licence per bundle, separate builds, contributors scoped to one
  dataset, a live app that cannot corrupt data.
- Harder: paths move; each bundle needs a manifest; cross-bundle `requires` must be kept honest.
- First fixes: bake chunk rules into the anatomy JSON at build time; the chunk editor writes
  `chunk_rules.json`.
- Open: manifest format; whether bundles ever live in separate repos or downloads; how a
  second model is aligned to Z-Anatomy space (the connectome and nerves depend on it).
