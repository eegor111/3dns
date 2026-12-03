# 0020. Core crosswalk and native IDs

Date: 2026-12-02

Narrows ADR 0015 point 4 (how feeders meet anchors) and replaces ADR 0017 point 2's build-time ID
translation ("translated onto FIPAT keys by the crosswalk"). Builds on ADR 0018 (`statements`) and
ADR 0019 (CC0 crosswalks, drop-in bundles).

## Context

- ADR 0017 assumed each ontology bundle (`fma`, `uberon`) would translate its own IDs into `TA2:` /
  `TNA:` keys at build time.
- In practice, external datasets already speak standard IDs (`UBERON:` in SCKAN and HuBMAP, `FMA:` in
  BodyParts3D, `wikidata:` or `TA2:` elsewhere), and ontologies have thousands of intermediate nodes
  with no FIPAT match. Forcing every contributor to write FIPAT-translation logic adds heavy cognitive
  load and breaks whenever a structure has no FIPAT key yet.
- Left and right counterparts are not interchangeable copies: right vs. left vagus nerve, recurrent
  laryngeal nerves, and cerebral hemispheres have distinct wiring, functions, and Wikipedia articles,
  and users click one side at a time in 3D. FMA gives separate IDs to left, right, and general
  structures, whereas FIPAT and UBERON pair a base ID with a side.

## Decision

1. **Every bundle keeps its native IDs.** A dataset wires its keys, trees, and `statements` in
   whatever standard ID system its source uses (`TA2:`, `TNA:`, `FMA:`, `UBERON:`, `wikidata:`, or
   its own prefix such as `yeo7:`). Statements (`ID_1 · relation · ID_2`) are never translated at
   build time.
2. **`.l` and `.r` are first-class sided keys across ID schemes** (`TNA:….l`, `TA2:….l`,
   `UBERON:….l`). A sided key represents that specific side's structure—matching FMA's dedicated
   left/right IDs 1-to-1 (`exact`) and carrying its own side-specific statements or articles where
   they differ—while linking back to its unsided base key for shared general facts.
3. **Bundles publish only the passports their own source knows.** FIPAT emits its FMA/TA98 links,
   UBERON emits its FMA/TA cross-references, Wikidata emits its external ID map (`*.sssom.tsv`,
   CC0-1.0 per ADR 0019). No bundle maps another bundle's data.
4. **The pipeline runner compiles one Core crosswalk** (`pipeline/` → `public/data/crosswalk/`),
   loaded by Core (`@core/store`):
   - **Only `exact` matches chain** into a shared identity cluster (synset), avoiding transitive drift
     across `close` or `broader` links.
   - `close`, `broader`, and `narrower` links stay separate as inspectable neighbours, never merged
     silently.
5. **Runtime resolution goes through Core's crosswalk.** Selecting or querying any ID resolves its
   exact cluster across all active extensions (3D meshes, Inspector cards, statements, articles).
   Display labels still prefer FIPAT's official English/Latin name when the cluster contains a FIPAT
   key (ADR 0017 point 1), falling back to the source's own label when none exists.

Rejected options:
- **Pre-translating every bundle onto FIPAT keys** (0017 point 2). Forces mapping work onto every
  contributor and invents awkward workarounds for ontology nodes outside FIPAT.
- **Chaining `close` or `broader` matches into the same cluster.** Merges distinct anatomical levels
  (e.g. whole structure vs subdivision) after two hops.

## Consequences

- Easier: contributors drop in datasets using native `UBERON:`, `FMA:`, `TA2:`, `TNA:`, or `wikidata:`
  IDs with zero custom mapping code; removing a bundle just reruns the crosswalk compiler.
- Easier: left/right asymmetries (vagus, hemispheres, vessels) work cleanly across FMA, FIPAT,
  UBERON, and 3D meshes.
- Harder: Core needs a lightweight crosswalk index (`O(1)` ID → cluster lookup + `.l`/`.r` → base
  fallback), and `pipeline/` needs a crosswalk build step after bundle runs.
