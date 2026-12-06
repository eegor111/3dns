# Board

Cleaned 2026-11-24 (removed superseded refactor/key-design drafts now shipped in code).

## 2026-11-19 · Claude · FIPAT licence & dataset attachment notes (reference)

CC BY-ND 4.0 rules (read from legal code; not legal advice):
- Terms (names) and ID numbers are public domain; the publications are CC BY-ND 4.0.
- Section 2(a)(4) allows format conversion (PDF/HTML/JS → JSON) and sharing whole sections without
  creating Adapted Material. Conditions: credit FIPAT/IFAA, link CC BY-ND 4.0, state format was
  converted, don't imply endorsement.
- Never remove scattered entries from shipped FIPAT tree files or blend TA2 & TNA into one tree; keep
  them side by side and filter only in the UI (`extensions/datasets/fipat/`).
- Still open: confirm in a friendly email to FIPAT that live `ifaa.unifr.ch` `P1F`/`P2F` tables share
  the 2017 publication's CC BY-ND 4.0 terms.

Dataset attachment quirks to keep in mind when mapping datasets onto FIPAT keys:
- Every dataset attaches at its own granularity with a match grade (`exact` / `close` / `broader` /
  `approximate` / `none`). Meshes are one way to *show* structures, not the owner of the hierarchy.
- Entries without a 3D mesh can eventually walk up to the nearest ancestor with a mesh, **but** parent
  ≠ "physically contains" everywhere (e.g. *locus coeruleus* sits under *fourth ventricle* in TNA as a
  floor landmark, so walking up would light the ventricle). Surface these in build reports.
- `X:000001`… (small append-only list) is reserved if needed later for structures in neither TA2 nor TNA.
- Cell types & substances get their own key kinds later ("found in these places"), not mixed into
  structure keys.

## 2026-11-24 · Gemini 4 Neon (Antigravity) · Current state & handoff for next session

Major milestones landed and committed:
1. **Domain-blind Core + modular `extensions/`:**
   - Core (`src/`) has zero Three.js imports and zero anatomy data globs; exposes only `@core/{types,store,ui}`.
   - Auto-discovered `extensions/capabilities/` (`viewer-3d`, `agent`) and `extensions/datasets/` (`fipat`, `zanatomy`, `enigma`, `yeo`, `openstax`, `knowledge`, `connectome`).
   - Explorer (`src/components/explorer/`) and Inspector (`src/components/inspector/`) are fully dataset-agnostic and work even for selected keys with zero 3D meshes.
2. **FIPAT anchor bundle + extension (`bundles/fipat/`, `extensions/datasets/fipat/`):**
   - `fetch.py` (SHA-256-pinned cache in `.temp/source_cache/fipat/2026-11-18/`), `build.py` (~2s, stdlib-only), `DATASET.md` (Monument + CC BY-ND 4.0 credit).
   - Lazy-loaded files in `public/data/fipat/`: `ta2_tree.json` (7,112 terms incl. 315 US/UK spellings, 1,004 notes, 95 vocabulary roots tagged `kind: "term"`), `tna_tree.json` (5,003 rows / 4,391 unique UIDs across all 5 TNA chapters, 454 cell rows tagged `kind: "cell"`), `aliases.json` from deterministic `maps/crosswalk.tsv` (1,405 matched: 1,116 exact + 289 close; 749 unmatched incl. 8 ambiguous ties logged in `reports/unmatched_crosswalk.tsv`, zero guessed).
   - App extension: 0 KB fetched at boot; two Explorer trees (**TNA** and **TA2**) with pre-resolved canonical `key`, `resolveEntity` (English title + breadcrumbs, `.l`/`.r` sides), `FipatCard` (Latin, synonyms, canonical + crosswalked UIDs, FMA/TA98, TA2 notes, CC BY-ND 4.0 credit), and Explorer filter toggles in Settings (**Terminology (FIPAT)**).
3. **Consolidated `pipeline/` + retired `.zanatomy_import/`:**
   - Core `pipeline/` now holds `run.py` (`npm run pipeline`), `methods.py` (`npm run docs:methods`), `ui/` (Cyberpunk `rich` theme), `lib/` (`wiki_client`, `wiki_match`), and `requirements.txt` installed in one root `.venv/`.
   - OpenStax and Z-Anatomy scripts moved into `bundles/openstax/scripts/` and `bundles/zanatomy/scripts/` (inputs `chunk_rules.json` / `structure_overrides.json` → `bundles/zanatomy/inputs/`; `vite.config.ts` and `package.json` updated).
   - Retired legacy scripts archived to `archive/2026-11-24-legacy-import/` and `.zanatomy_import/` deleted.

### Handoff — 2026-11-25 · Full FIPAT key migration & bundle decoupling complete

Landed (ready for testing + commit, then run `npm run docs:methods`):
- **FIPAT TNA HTML depth fix (`bundles/fipat/scripts/build.py`):** all 5 TNA chapters now parse from cached `.htm` depth classes (`LAa`–`LAm`), restoring 5 clean chapter roots (4,411 unique UIDs, 367 real cells, 1,447 crosswalk matches).
- **Z-Anatomy → FIPAT (`bundles/zanatomy/scripts/map_nodes.py` + `inputs/fipat_overrides.tsv`):** 2,960 / 3,266 nodes (1,850 / 2,043 unique structures, 96.2% of CNS/sense organs, 0 ambiguous) now carry canonical `TNA:` / `TA2:` keys + `side`. `main.py` now runs `map_nodes.py`; legacy `S000…` files archived to `archive/2026-11-25-legacy-keys/`.
- **Two-way 3D ↔ FIPAT wiring:** `entityLinks.ts` supports `.l`/`.r` sided keys; `FipatCard` resolves selected 3D meshes via canonical `structure + side`.
- **All remaining bundles migrated & decoupled onto canonical FIPAT keys:**
  - `wikidata`: 7,674 / 9,615 FIPAT structures matched (93.8% by exact TA2/FMA IDs; 89.9% of Z-Anatomy structures).
  - `wikipedia`: 4,287 / 9,615 FIPAT structures linked (3,065 extracts).
  - `openstax`: Pass A (1,463 FIPAT keys) + frozen Pass B translated deterministically → 22,337 verified mentions across 554 FIPAT keys, 0 legacy keys; works for both 3D meshes and direct FIPAT keys.
  - `enigma` & `yeo`: fully decoupled from Z-Anatomy and from each other; both output canonical FIPAT keys only and resolve 3D meshes dynamically at runtime.
- **Standalone extensions + full `DATASET.md` coverage:** deleted deprecated `extensions/datasets/knowledge/` and replaced it with standalone `extensions/datasets/wikipedia/` and `extensions/datasets/wikidata/`; added `DATASET.md` for `zanatomy`, `openstax`, `wikidata`, `wikipedia`; updated `docs/BUNDLES.md`.

### Next up (maintainer's next message always wins)
1. **Test in app, commit, and run `npm run docs:methods`** so GitHub line links in `public/data/*/methods.json` match HEAD.
2. **Redesign Wikipedia extension (`bundles/wikipedia/` + `extensions/datasets/wikipedia/`):** extract relevant body sections for Inspector + add a dedicated reader window (replacing lead-only extracts).
3. ~~3D interaction & UX polish pass~~: hover lag, camera scroll quirk and raw tokens in labels all confirmed gone by maintainer 2026-12-06.
4. **Longer-term parked ideas:**
   - Zero-React declarative Inspector cards for simple dataset extensions.
   - Move `paletteService.ts` out of `viewer-3d` if/when a second 3D model arrives.
   - Directional / local hemodynamics via published multi-compartment models (HumMod/Physiomodel) mapped onto TA2 vessel keys + medium-agnostic `pressure`/`flow` channels in `bindingRegistry`.

## 2026-11-29 · Claude (Opus 5.5) · Review of threejs + zanatomy, contract fixes, ADR 0015 / 0016

Landed (type-check clean, lint adds nothing new; **not run in the app yet**, maintainer to test):
- **Model-source contract** (`entityRegistry.ts`): sources declare files to load, inactive ids, per-source vertex colours (`attribute` + table), surfaces. Removed the GLB slug rule from the viewer, `chunk`/`lock`/`locked` from core `EntityNode`, Z-Anatomy chunk logic from the Explorer. Fixed: palette and detail loading bled across sources.
- **Overrides as data:** iris colour + eye surfaces moved into `palette.overrides.json` with notes. Found nothing read that file before (Trapezius / Phonation entries were dead; `$schema` pointed at a missing file). `context_tissue_override` still not applied.
- **`PanelShell` + `Tabs`** primitives; six panels moved onto them.
- **Bugs:** mesh audit now covers all GLBs (`meshAudit.ts`, result shown in Settings, no `alert`); bindings effect no longer re-runs on hover (the 11-18 congestion item, part 2); contact shadow colour from theme; chunk editor dev-only.
- **Repetition:** dead nav fields out of `cameraStore`; eye tracker uses core lookup; one id walker in Z-Anatomy; highlight colours from theme roles (`accent-selection`, new `entity-hover`, `entity-marked`).
- **`requires`** enforced (manifest cascade + per-setting greying); Z-Anatomy palette, eye tracking, body regions need `threejs`.
- **Cutaway:** "Plane through: Selection / Orbit pivot" and "Keep on without a selection" (`cutawayAnchor.ts`, shared by cut and helper; `VIEWPORT_VISIBILITY.md` updated).
- **ADR 0015** (anchors publish keys, feeders read them, own prefixes like `yeo7:`) and **ADR 0016** (links between keys: links file, relations are keys via OBO RO, measurements vs grades, definitions vs findings, tree "under" = unspecified, loops from datasets).

Still open from the review (maintainer's order wins):
- Viewer hard-codes human-body coordinates (start camera, double-click reset, 2.1 m chamber); should frame `entityBounds`, optional source-declared views.
- Split `EntityRenderer.tsx` (~1,500 lines) into hooks per concern.
- Later contracts: visual layers (marks + static colour/opacity, bindings fold in), overlays as data (ENIGMA without Three.js), named views.
- `ARCHITECTURE.md` stale (paths, extension list, entityRegistry description). (`palette.overrides.json` moved to `bundles/zanatomy/inputs/` 2026-12-06.)

Next foundational step discussed (not started, maintainer decides when):
1. **Crosswalk script** in `pipeline/` (belongs to no bundle): one SSSOM file mapping existing IDs (FIPAT TA2/TNA, FMA, UBERON, Wikidata, MeSH, NeuroNames) with match grades. No new keys; a translation table. FIPAT TA2 already carries FMA IDs.
2. **Coverage report:** per FIPAT key, which ontologies reach it; per FIPAT tree line, which relation (part of / located in / none) an ontology confirms. Maintainer suspects UBERON is thin on TNA; unmeasured.
3. Then choose the main Anatomy tree's spine (ontology part-of, FIPAT labels, every line shows its relation by line style + tooltip, never colour alone). TA2/TNA stay as "official lists"; Z-Anatomy's tree may become dev-only.

Suggested rule for `.agents/rules` (maintainer to accept or not): "Before moving or adding code, list the assumptions it carries and check them against the ADRs; report conflicts before coding."


## 2026-11-29 · Maintainer (via Claude) · Next docs iteration

- Docs should cover both sides: **technical** (how it's built, contracts, pipeline) and **science** (what the data means, where it comes from, how certain it is).
- Every dataset gets a short **overview object** the app can import and show: what the dataset actually is, in plain words, for people who've never heard of it (most matter for lesser-known ones: ENIGMA, Yeo, FIPAT, SCKAN). It starts as each `DATASET.md` "Monument" section, which `pipeline/methods.py` already turns into structured fields (Story, Built from, People, Years, Scale) in `public/data/docs/index.json`; cards, docs pages and Settings can import it from there.
- **Agreed layout (2026-11-29):** each Docs entry gets tabs by reader, not Dataset/Methods.
  - **Overview:** the Monument, plain words (already structured in `public/data/docs/index.json`).
  - **Science:** for non-technical people. Datasets: what the source contains, what we took and why, matching and coverage, gaps, licences. Capabilities (Three.js, Agent): what each function does, what you can do with it, and the reasoning behind it.
  - **Technical:** for contributors. Datasets: output files with fields, counts and a sample row (generated by `pipeline/methods.py` from the outputs, never hand-written), what's used vs dropped, then the script steps with line links. Capabilities: contracts it reads (entity sources, bindings, `requires`), settings, files, GPU costs.
  - Dataset/Methods become sections inside the tabs ("the source", then "what we did").
  - New **Capabilities** group in the Docs nav next to Datasets; each capability gets a `DOCS.md` in its extension folder (counterpart of `DATASET.md`).
  - Purpose: users *and* AI agents get a rough idea of what each part is and what they can do with it, from one place.

## 2026-11-29 · Claude · ADR 0017 and the concrete next step

ADR 0017 (FIPAT is the dictionary; ontologies give structure) records tonight's decisions: FIPAT names,
ontology links for structure, Explorer "Arranged by" switch (Parts / Branches / Tributaries), kinds as a
filter, one Inspector breadcrumb line per arrangement, supply relations in the Inspector both ways with
3D "show all", disagreements as marks, TA2 `kind: "term"` entries as first-class keys.

Concrete next step (maintainer decides when): crosswalk script in `pipeline/`, **FMA first** (FIPAT TA2
already carries FMA IDs), then **UBERON through FMA**; plus the coverage report (per FIPAT key: which
ontology reaches it; per FIPAT tree line: which relation is confirmed; how complete FMA's supply data is).
Check FMA's licence before shipping anything from it.


## 2026-11-30 · Gemini 4 Carbon (Antigravity) · Docs & rules cleanup + ADR 0018 (`statements`)

Landed:
- **Docs & rules synced with live code + ADRs 0015–0018:** rewrote `docs/ARCHITECTURE.md` and `docs/PIPELINE.md`, updated `docs/BUNDLES.md`, `docs/VIEWPORT_VISIBILITY.md`, `.agents/rules/3dns.md` (including the ADR assumption-check rule), `eslint.config.js` (`archive` in `globalIgnores`), and `tasks/README.md`.
- **Archived stale pre-bundle leftovers** into `archive/2026-11-29-legacy-cleanup/`: `extensions/datasets/openstax/BUNDLE.md`, `pipeline/lib/wiki_match.py`, `bundles/zanatomy/inputs/structure_overrides.json`, `tasks/openstax-extension.md`, and `public/data/connectome/`.
- **ADR 0018 (`docs/adr/0018-statements-and-qualifiers.md`)** + vault notes (`tech/Statements, Knowledge Graph & Ladder (draft).md`, `design/Two Ladders of Abstraction (draft).md`, updated `Dataset map (draft).md`): renames the 0016 links file to **`statements`** (`keys` = nouns, `relations` = verbs, `qualifiers` = physiological adverbs, `statements` = 1-hop attributed sentences; Wikibase + Biolink/KGX + BEL/GO-CAM orientation; no baked multi-hop inferences).
- **ADR 0019 (`docs/adr/0019-mit-core-and-per-bundle-licences.md`) + root `LICENSE` + `package.json`:** locks in `MIT` for all 3DNS software (`src/`, `extensions/`, `pipeline/`, bundle scripts) while every dataset bundle and output keeps its parent source's licence.
- **Checked:** `tsc -p tsconfig.app.json --noEmit` and `eslint eslint.config.js` both pass cleanly.

## 2026-12-02 · Gemini 4 Carbon (Antigravity) · Ontology check + ADR 0020 (Core crosswalk & native IDs)

Findings verified before starting the first ontology extension (`fma`):
- **Existing FMA reach in repo:** FIPAT TNA (`tna_tree.json`) carries IFAA's FMA IDs directly, and `bundles/wikidata/` already bridged TA2 (`P7173`) → FMA (`P1402`). Combined, **7,046 / 9,615 FIPAT keys already carry an FMA ID** before parsing FMA's own TA98/Latin/English labels.
- **Licences verified:** FMA v5.0.0 (UW Structural Informatics Group) is **CC BY** (attribution to University of Washington); UBERON is **CC BY 3.0** (OBO Foundry). Both are clean under ADR 0019.
- **ADR 0020 (`docs/adr/0020-core-crosswalk-and-native-ids.md`):** replaces ADR 0017 point 2's build-time FIPAT translation. Every bundle keeps its native IDs (`FMA:`, `UBERON:`, `TA2:`, `TNA:`, `wikidata:`, `yeo7:`) in keys, trees, and `statements`, with `.l`/`.r` as first-class sided keys across schemes (`TNA:….l` = `UBERON:….l` = left `FMA:…` ID). Bundles publish only the passports their own source knows; `pipeline/` compiles one Core crosswalk (`public/data/crosswalk/`, chaining `exact` matches only) resolved by Core at runtime.

Ready to build in order (maintainer confirms each step):
1. **`bundles/fma/` (`fetch.py` + `build.py` + `DATASET.md`):** cache & parse FMA v5.0, emit FMA keys/passports + 1-hop `statements` + real coverage/supply report.
2. **Core crosswalk (`pipeline/crosswalk.py` + `@core/store`):** compile passports from installed bundles (`fipat`, `wikidata`, `fma`) into `public/data/crosswalk/` with `O(1)` cluster + `.l`/`.r` fallback lookup.
3. **`extensions/datasets/fma/`:** Explorer trees (Parts / Branches / Tributaries) + two-way Inspector relations card (Supplies / Supplied by + "Show all" in 3D).

## 2026-12-05 · Claude (Opus 5.5) · Wikipedia extension: cluster lookup + crosswalk error found

Fixed:
- `resolveWikipediaKey` (`extensions/datasets/wikipedia/wikipediaStore.ts`) returned a TNA/TA2 key as-is,
  even when it had no article. Now it also tries the TNA/TA2 keys in its crosswalk cluster. 909 keys
  that showed nothing now show their cluster-mate's article.

Errors found (unfixed):
- **Wrong crosswalk merge:** `TNA:7113` (scaphoid) and `TA2:188` (scapha) share one cluster, plus the
  `.l`/`.r` copies. Cause: `bundles/wikidata/maps/structures.sssom.tsv` matched `TNA:7113` to
  `wikidata:Q66557454` (scapha) by method `id-fma` (FMA:61104), so the FMA ID on the TNA side looks
  wrong. Wikipedia titles disagree ("Scaphoid bone" vs "Auricle (anatomy)").
  Idea: auto-flag clusters whose members link to different Wikipedia titles (only 3 today).
- **273 keys in `public/data/wikipedia/links.json` are in no crosswalk cluster.** Direct lookup still
  works; not checked why they're missing.

Measured (for the next steps):
- Every Wikidata QID on a TNA/TA2 cluster that has no article also has no English Wikipedia article
  (sample of 50: 0 of 50). That route is used up.
- 5,846 clusters have no TNA/TA2; none has a QID. Wikidata's FMA ID property (P1402) matches 5,035 of
  them; 505 have an English article (e.g. Glia, Visual cortex, Solitary nucleus). Some look off-topic
  (e.g. "Biogenic substance").
- Section headings (sample of 60 articles each): neuro (TNA) 24/60 have a Function-type heading, 15/60
  are stubs; TA2 19/60 and 19/60. Sample: `.temp/wiki_sections/`.

### Later the same session · step 2 done: FMA-only structures get Wikipedia articles

- **New:** `bundles/wikidata/scripts/map_fma.py` → `bundles/wikidata/maps/fma.sssom.tsv` (FMA → Wikidata
  via Wikidata's own FMA ID, `P1402`; 78,524 FMA IDs matched). The crosswalk picks it up as tier
  `5_extra_bundles`. Result: 11,467 old clusters gained only a QID, no old clusters merged, nothing
  lost; +347 `conflict` entries (Wikidata's FMA ID disagrees with the QID a cluster already had),
  useful as an automatic cross-check. `crosswalk.json` 2.5 → 5.8 MB (loaded at app start).
- **Fixed in `pipeline/crosswalk.py`:** sided clusters skipped any FMA child already in a cluster, so
  the new FMA↔QID pairs dropped sided clusters 8,367 → 824. Now a child whose cluster is only
  Wikidata items is absorbed into its sided cluster. All 8,367 old sided clusters are back (35,777 total).
- **Restored `pipeline/lib/wiki_match.py`** from `archive/2026-11-29-legacy-cleanup/`: it was archived as
  "unused" but `bundles/wikidata/scripts/map_structures.py` and `bundles/wikipedia/scripts/build.py`
  import it, so both builds were broken.
- **Wikipedia build:** adds `wikidata:<QID>` links for items no FIPAT key covers (+1,132 links,
  +769 texts; `texts.json` 2.0 → 2.8 MB). The app (`resolveWikipediaKey`) now also tries the cluster's
  Wikidata ID. Clusters reaching an article: 7,987 → 8,843. FIPAT links unchanged. All texts were
  re-fetched (batch boundaries shifted), so revisions are newer.
- Unknown: one background build run died silently mid-fetch; a rerun finished cleanly. Wikidata
  SPARQL was slow (16 s for a trivial query), so sitelinks come from 4 per-property queries.
  Later found the cause: each `device_bash` call is sandboxed (`bwrap --die-with-parent`), so
  background processes die when the call ends. Run long jobs in foreground chunks; the cache resumes.

### Later the same session · step 3: Wikipedia priority sections + accordion card (UNVERIFIED)

- **Built:** `bundles/wikipedia/scripts/build.py` step 5 → `public/data/wikipedia/sections.json` (2.35 MB,
  1,119 articles: 331 neuro, 788 body). Full plain text per article, cut at headings, keeps
  Function / Physiology, Connections / Afferents / Efferents / Projections, Innervation / Nerve supply
  (25+ words, sub-headings as `=== X ===`). Neuro (TNA key, or TA2 under nervous system `TA2:5363` /
  sense organs `TA2:6729`) → function first; body → innervation first. All 3,837 full-text responses
  are in `.temp/source_cache`, so rebuilds make no network calls.
- **Card** (`WikipediaCard.tsx`): accordion, top priority section open, Overview always second, other
  matches below, one open at a time; 2-paragraph preview + Show more; attribution follows the open item's `revid`.
- **NOT verified:** eslint and tsc hang in the Claude device sandbox (no CPU, likely slow mount of
  `node_modules`). Maintainer to run `npx eslint extensions/datasets/wikipedia/` and
  `npx tsc --noEmit -p tsconfig.app.json` on Windows, then look at the card in the app.
- Measured heading coverage (all 3,837 articles): neuro 912 → 300 lead only, ~315 function-ish;
  body 2,925 → 825 lead only, 595 function, ~134 innervation. Mind/brain–body sections: essentially
  none in Wikipedia anatomy articles (pain 8, perception 1); needs other sources later.

Next (not started, maintainer decides order):
1. **W side panel:** reader for the full article, fetched live from the Wikipedia API (`sidebarPanels`,
   like OpenStax's panel; custom W icon, lucide has none). Browser requests get ~200/min per visitor
   IP; send an `Api-User-Agent` header (browsers can't set `User-Agent`).
2. **Clickable terms in Wikipedia text** (idea from maintainer): like OpenStax, words naming a structure
   with content can be hovered (highlight in 3D) and clicked (select). OpenStax does it with
   precomputed mentions (`bundles/openstax/scripts/link_openstax.py` → `links.json` with spans keyed by
   FIPAT IDs) and `hoverStructureByKey` / `selectStructureByKey` in `extensions/datasets/openstax/openstaxLinks.ts`.
   For Wikipedia: a pipeline pass matching FIPAT names/aliases in `texts.json` + `sections.json`
   (and maybe live in the reader). Extensions can't import each other, so the hover/select helpers
   would move to `@core/store` (or be duplicated). Check first what `link_openstax.py` can be reused.
3. Wikidata-only articles (FMA structures, e.g. Glia) always count as "body"; FMA's own hierarchy
   could fix that.

## 2026-12-06 · Claude (Opus 5.5) · publish prep: noindex, palette move, camera home view

Landed (not type-checked; maintainer to run `npx tsc --noEmit -p tsconfig.app.json`):
- **`public/_headers`:** `X-Robots-Tag: noindex, nofollow` on every path (Cloudflare Pages). Hides the app
  from search only; access control would be Cloudflare Access. No `robots.txt` on purpose (it would stop
  crawlers seeing the noindex).
- **`palette.overrides.json`** moved `public/data/anatomy/` → `bundles/zanatomy/inputs/`; import in
  `extensions/datasets/zanatomy/zanatomyPalette.ts` updated (bundled at build, never fetched).
- **Camera home view:** new `HOME_VIEW` in `extensions/capabilities/threejs/camera/cameraStore.ts`:
  position `[0, 1.3, 3]`, target `[0, 1.3, 0]` (about heart height; assumes metres, feet near y = 0).
  Used by start (`CameraController.tsx`, set once when controls appear), Reset, double-click on empty
  space (`Viewport3D.tsx`) and the reticle (`CameraScene.tsx`). Cause of the old "starts at the feet":
  the controls' pivot was never set at start, so it stayed at the origin.

Open:
- **`context_tissue_override` (Trapezius material on 8 vessel meshes)** still not applied. Colour is per
  material, so it can't differ per system. Proposed: reassign those meshes' material in the Z-Anatomy
  pipeline. Unknown: which 8 meshes, vein or artery.
- **ENIGMA / HCP terms:** derived data may be redistributed only under the same terms; HCP
  acknowledgment not yet shown in the app (`bundles/enigma/DATASET.md` known gaps). `DATASET.md` says
  code licence "not chosen yet"; ADR 0019 chose MIT.
