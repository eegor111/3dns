# 3DNS Data Pipeline

How offline scripts turn public sources into `public/data/` and `public/models/`.
Per-bundle contract and status: `BUNDLES.md`. Per-dataset details: `bundles/<name>/DATASET.md`.
Checked against code 2026-11-29.

## Setup

- **One root Python venv:** `.venv/` (`pipeline/requirements.txt`: `rich`, `python-dotenv`; optional `numpy`).
- **Z-Anatomy Blender steps only** (`bundles/zanatomy/`):
  - `bundles/zanatomy/.env`: `BLENDER_EXECUTABLE_PATH`, `SOURCE_BLEND_FILE`.
  - `bundles/zanatomy/scripts/package.json`: `gltf-transform` for `process_gltf.js` (`EXT_meshopt_compression` + quantization).
- **Network cache:** fetched upstream sources and API responses cache in `.temp/source_cache/<bundle>/` (gitignored, SHA-256 / revision pinned where supported).

## Core tooling (`pipeline/`)

`pipeline/` belongs to no single dataset:

| File | Does |
| :--- | :--- |
| `pipeline/run.py` | Discovers `bundles/<name>/`, reads `STEP_ORDER` from `DATASET.md`, runs each script in an isolated subprocess, then refreshes `methods.json`. |
| `pipeline/methods.py` | Self-documenting generator (ADR 0005). Parses each bundle's `DATASET.md`, script docstrings, `STEP` dicts, function line ranges (linked to the checked-out GitHub commit), `inputs/` judgment calls, and `reports/` counts into `public/data/<bundle>/methods.json` + `public/data/docs/index.json`. |
| `pipeline/lib/wiki_client.py` | Serialized, cached MediaWiki / Wikidata SPARQL HTTP client (`User-Agent`, `maxlag`, `Retry-After`). |
| `pipeline/ui/` | Shared terminal formatting (`rich` theme). |

## Commands (`package.json`)

| Command | Runs | When to use |
| :--- | :--- | :--- |
| `npm run pipeline` | `pipeline/run.py` | Interactive bundle picker (`--list`, `--all`, or `<bundle> …` via CLI) |
| `npm run docs:methods` | `pipeline/methods.py --all` | Regenerate all `methods.json` + `public/data/docs/index.json` (**run after committing** so GitHub line links match `HEAD`) |
| `npm run zanatomy` | `bundles/zanatomy/scripts/main.py` | Headless Blender export + `chunk_rules.py` + `map_nodes.py` |
| `npm run chunk-rules` | `bundles/zanatomy/scripts/chunk_rules.py` | Re-bake `bundles/zanatomy/inputs/chunk_rules.json` into `public/data/anatomy/*.json` (also triggered by Vite dev server) |
| `npm run structures` | `bundles/zanatomy/scripts/map_nodes.py` | Re-map Z-Anatomy hierarchy nodes onto canonical FIPAT keys |
| `npm run pns` | `bundles/zanatomy/scripts/compile_pns.py` | Experimental peripheral nerve skeletonizer (Blender) |
| `npm run openstax` | `bundles/openstax/scripts/fetch_openstax.py` | Fetch & parse OpenStax A&P 2e TOC, index, and sections |
| `npm run openstax:link` | `bundles/openstax/scripts/link_openstax.py` | Deterministic Pass A + frozen Pass B mention linking |
| `npm run openstax:ai-prep` | `bundles/openstax/scripts/link_openstax_ai.py --export-packets` | Export/compare frozen AI Pass B packets |
| `npm run openstax:dynamics` | `bundles/openstax/scripts/extract_openstax_dynamics.py` | Scan OpenStax sections for candidate physiological variables |

Every bundle script is also runnable directly from the repo root: `.venv\Scripts\python.exe bundles/<name>/scripts/<step>.py`.

## Generated outputs (`public/`)

| Path | From bundle / tool |
| :--- | :--- |
| `public/data/docs/index.json` | `pipeline/methods.py --all` (bundle index + structured Monument overviews) |
| `public/data/<bundle>/methods.json` | `pipeline/methods.py` (per-bundle `DATASET.md` + step docs + decisions + report numbers) |
| `public/data/fipat/{ta2_tree,tna_tree,aliases}.json` | `bundles/fipat/` |
| `public/data/anatomy/*.json`, `public/models/anatomy/*.glb` | `bundles/zanatomy/` (+ `ZANATOMY_QUIRKS.md` for Blender/mesh rules) |
| `public/data/wikidata/structures.json` | `bundles/wikidata/` |
| `public/data/wikipedia/{links,texts}.json` | `bundles/wikipedia/` |
| `public/data/text/openstax/**` | `bundles/openstax/` |
| `public/data/enigma/{graph,manifest,variants/*}.json` | `bundles/enigma/` |
| `public/data/yeo/networks.json` | `bundles/yeo/` |
| `public/data/substances.json` | Earlier substance seed list (to become its own anchor bundle under ADR 0014/0015) |

## Planned (decided, not built yet)

Update this section as each lands:

1. **Docs generator upgrade (`pipeline/methods.py`):**
   - Auto-inspect generated output files to emit field names, row counts, and a sample row for the **Technical** tab in `DocsPage` (never hand-written).
   - Parse `extensions/capabilities/<name>/DOCS.md` alongside `bundles/<name>/DATASET.md` so `public/data/docs/index.json` feeds both **Datasets** and **Capabilities** (`Overview · Science · Technical` reader tabs), and expose each dataset's Monument fields as a shared overview object for cards, Docs, and Settings.
2. **Core crosswalk compiler & ontology coverage (`pipeline/`, belongs to no bundle; ADR 0020):**
   - Compiles per-bundle passports (`TNA:`, `TA2:`, `FMA:`, `UBERON:`, `wikidata:`, `TA98`) into one Core crosswalk (`public/data/crosswalk/` + master `*.sssom.tsv`), chaining `exact` matches only (including 1-to-1 `.l`/`.r` sided keys ↔ FMA left/right IDs) and keeping `close`/`broader`/`narrower` separate.
   - Emits a coverage report measuring which ontologies reach each FIPAT key and which FIPAT tree edges are confirmed as `part of` vs `located in` vs untyped.
   - **Relations compiler (`pipeline/relations.py`, built 2026-12-06):** runs after the crosswalk in `run.py --all` (or `--relations`); collects every verb in `public/data/*/statements.tsv`, joins the pinned Relation Ontology release (CC0) and `pipeline/inputs/relations.tsv` (plain two-way wording, group, passports), writes `public/data/relations/relations.json` + `pipeline/reports/relations_report.json`; exits non-zero if a verb in use has no wording.
3. **Native IDs, feeder loop, and `Requires` build order (ADR 0015, 0020):**
   - Bundles keep their source's native IDs (`FMA:`, `UBERON:`, `TA2:`, `TNA:`, `yeo7:`) in trees and `statements` without build-time translation into FIPAT keys.
   - Feeders (`wikipedia`, `openstax`) cover published keys across bundles, and `pipeline/run.py --all` resolves topological order from each bundle's `DATASET.md` `Requires` section.
4. **Shared statements between keys (ADR 0016, 0018):**
   - Bundles with relationships (`enigma`, `yeo`, `fipat`, future ontologies/atlases) publish a tabular `statements` file (`subject · predicate · object` + qualifiers + provenance + raw measurements, 1-hop sourced claims only), indexed across bundles without coupling them.
