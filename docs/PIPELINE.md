# 3DNS Data Pipeline

How app data is made. Offline. Python + headless Blender + Node.
Code: `.zanatomy_import/`. Output: `public/`.
Checked against code 2026-10-16.

## Setup

- Python venv: `.zanatomy_import/.venv` (`requirements.txt`).
- Node deps: `.zanatomy_import/package.json` (gltf-transform).
- `.zanatomy_import/.env`: `BLENDER_EXECUTABLE_PATH`, `SOURCE_BLEND_FILE` (Z-Anatomy `.blend`),
  optional `OUTPUT_JSON_DIR`, `OUTPUT_GLB_DIR`, `TEMP_DIR` (default `.temp`).

## Commands


| npm script              | Runs                          | Makes                                        |
| :---------------------- | :---------------------------- | :------------------------------------------- |
| `import` (= `zanatomy`) | `main.py`                     | anatomy JSON + GLB models                    |
| `sync`                  | `download_connectome_data.py` | downloads ENIGMA files →`sources/enigma/`   |
| `connectome`            | `connectome.py`               | brain region graph + density variants; regions → meshes via `connectome_regions.json` (hand-made, ADR 0003 §7) |
| `parse-hcp`             | `parse_hcp.py`                | tract curves between connected regions, drawn by rules (reads HCP842 metadata only) |
| `pns`                   | `compile_pns.py`              | peripheral nerve bundles (from nerve meshes) |
| `structures`            | `structures.py`               | structure keys on anatomy nodes + `structures.json` (also runs inside `import`) |
| `chunk-rules`           | `chunk_rules.py`              | bakes chunk rules (`chunk`, `lock`, `locked`) into anatomy JSONs (runs inside `import` and `structures`) |
| `match`                 | `match_sources.py`            | Wikidata item, anatomy IDs, Wikipedia link per structure (network) |
| `wikipedia`             | `fetch_wikipedia.py`          | Wikipedia lead sections → `text/wikipedia.json` (network) |
| `substances`            | `substances.py`               | append-only substance keys (`public/data/substances.json`) from GtoPdb + OpenStax index (network) |
| `openstax`              | `fetch_openstax.py`           | OpenStax A&P 2e TOC, index, and parsed sections → `public/data/text/openstax/` (network) |
| `openstax:link`         | `link_openstax.py`            | Pass A links (structures, substances, topics) → `public/data/text/openstax/links.json` |
| `openstax:ai-prep`      | `link_openstax_ai.py`         | exports Pass B packets/vocabulary/schema → `.temp/openstax_pass_b/` and compares Pass B JSON |
| `openstax:dynamics`     | `extract_openstax_dynamics.py` | Pass A deterministic dynamics/variables report → `.temp/lesson-dynamics-backlog.md` |

Order on a fresh clone: `import` → `sync` → `connectome` → `parse-hcp` → `pns`.
Knowledge layer: `structures` → `match` → `wikipedia`; `openstax` → `substances` → `openstax:link` (`openstax:ai-prep`, `openstax:dynamics` after).
(`parse-hcp` reads the connectome graph; `pns` reads the anatomy JSON; `substances` reads OpenStax index links when present.)

## `structures`: structure keys (ADR 0003)

- Every anatomy node gets `structure` (key, e.g. `medulla-oblongata`); left/right meshes also get `side`.
  Key = slug of the name without `.l`/`.r`/`.g`. Recomputed every run (generated data).
- `public/data/structures.json`: one row per structure. **Append only**: new keys are added,
  existing rows are never rewritten or deleted. Keys that no longer match a node = orphans, reported.
- `structure_overrides.json`: name → key, for typos and renames (point a new name at the old key).
- Collisions (two names, one slug) stop the run before writing. Report: `reports/structures_report.json`.
- Side of a mesh without a suffix is inferred only from its pair partner, never from the parent
  (Z-Anatomy files midline structures like the basilar artery under sided parents).

## `chunk-rules`: core vs detail (ADR 0003, ADR 0006)

- Rules from `.zanatomy_import/chunk_rules.json` (whitelist, blacklist, folders, system defaults)
  are baked into `public/data/anatomy/*.json` at build time (`npm run chunk-rules`).
- Every node carries its pre-calculated `chunk` (`core` | `detail`), `lock`, and `locked` status.
- Live client builds consume only the contract files in `public/data/anatomy/` without runtime rules evaluation.
- Dev-only chunk editor in ExplorerPanel modifies `chunk_rules.json` via `/api/save-chunk-rules` and
  re-applies in memory, keeping hand-made rules separate from generated hierarchy data.

## `match` + `wikipedia`: sources (ADR 0003)

- `match` fills `structures.json` rows: `wikidata`, `ids` (fma, uberon, ta98, ta2), `description`
  (Wikidata, CC0), `wikipedia` {title, kind}, `match` (method), `review: "unreviewed"`.
  1. Wikidata label/alias = name, **and** the item has an anatomy ID (FMA/UBERON/TA98/TA2).
     The ID filter is what stops "Olive" matching the fruit.
  2. Else, or if the item has no article: a Wikipedia page with that exact title whose item is anatomical.
- Wikipedia link kinds: `article` (about this structure), `redirect` (usually a synonym, sometimes
  broader), `section` (part of a broader article; link only).
- Never touches rows with `review` approved/rejected. Default: only new rows; `--redo`: all unreviewed rows.
  Toss-ups (two equally good items) are kept in `alternatives` and listed in `reports/match_report.json`.
- `wikipedia` fetches only the lead section, plain text, for `article` and `redirect` links.
  Keyed by title, with revision ID; licence + attribution template in the file header.
- Network etiquette (`modules/wiki_client.py`): descriptive User-Agent, requests in series,
  `maxlag`, honours `Retry-After`. Every response cached in `.temp/source_cache`
  (delete it to force fresh copies). First full run: ~25 SPARQL + ~100 Wikipedia API requests.
- First run 2026-11-07: 1,490/2,041 structures on Wikidata, 1,132 with a Wikipedia link,
  1,065 with a summary (1,006 articles).

## `import`: anatomy

```
Z-Anatomy .blend
  1. palette harvest   colors → palette.source.json (validated)
  2. scan              hierarchy → one JSON per system
  3. menu              pick systems + chunks (core / core+detail)
  4. extract           raw GLB per system        → .temp/raw
  5. optimize          decimate per thresholds   → .temp/optimized
  6. post-process      gltf-transform: quantize + EXT_meshopt_compression → models dir
```

- Steps 1, 2, 4, 5 run in headless Blender (`modules/blender/`), orchestrated from `modules/runners/`.
- Step 6: `process_gltf.js` (Node).
- Config: `chunk_rules.json` (core vs detail), `pipeline_config.json` (decimation thresholds),
  `optimization_cache.json` (cache). Reports: `reports/`.

## Outputs


| Path                                                      | What                                | From                                             |
| :-------------------------------------------------------- | :---------------------------------- | :----------------------------------------------- |
| `public/data/anatomy/<system>.json`                       | hierarchy per body system (7 files) | `import`                                         |
| `public/data/structures.json`                             | one row per structure (CC0)         | `structures` (append only), `match` (fills rows) |
| `public/data/substances.json`                             | one row per substance (CC0/ODbL/CC BY-SA 4.0) | `substances` (append only, GtoPdb + OpenStax + Wikidata) |
| `public/data/text/wikipedia.json`                         | Wikipedia lead sections (CC BY-SA 4.0) | `wikipedia`                                   |
| `public/data/text/openstax/`                              | OpenStax A&P 2e TOC, index, sections, Pass A `links.json` (CC BY-NC-SA 4.0) | `openstax`, `openstax:link` |
| `public/data/anatomy/palette.source.json`                 | harvested colors                    | `import`                                         |
| `public/data/anatomy/palette.overrides.json`              | color overrides                     | hand-edited (not checked)                        |
| `public/models/anatomy/`                                  | optimized GLBs                      | `import`                                         |
| `public/data/connectome/connectome_graph.json`            | 82-region graph, optimal density    | `connectome`                                     |
| `public/data/connectome/manifest.json`                    | catalog of density variants         | `connectome`                                     |
| `public/data/connectome/variants/connectome_p0…p99.json` | graph per density percentile        | `connectome`                                     |
| `public/data/connectome/tract_bundles.json`               | tract paths                         | `parse-hcp`                                      |
| `public/data/connectome/body_nerve_bundles.json`          | nerve paths                         | `pns`                                            |
| `public/data/connectome/neuromodulation_systems.json`     | neuromodulator systems              | not made by any script found; origin not checked |

## Sources (in `.zanatomy_import/sources/`)


| Source                                      | Used by         | Licence                     |
| :------------------------------------------ | :-------------- | :-------------------------- |
| Z-Anatomy`.blend` (path in `.env`)          | `import`, `pns` | CC BY-SA 4.0, some parts NC |
| `enigma/` (ENIGMA Toolbox, MICA-MNI GitHub) | `connectome`    | not verified                |
| `HCP842.1mm/` (HCP842 tractography atlas)   | `parse-hcp`     | not verified                |

## Coordinates

- Neuro sources: MNI152 mm. Scene: glTF meters, Y up.
- Transform: `mni_to_3dns()` in `parse_hcp.py`. mm → m, offset to head center `[0, 1.630, -0.028]`.
- **To verify:** it maps axes 1:1 (MNI y → scene Y). MNI y = anterior, scene Y = up.
  Either axes are swapped by the caller, or this is a bug.

## Known drift / debt

- Folder still named `.zanatomy_import` (hidden dot folder; does more than Z-Anatomy now).
- Old vault docs mention `curation_rules.json`; real file is `chunk_rules.json`.
- `test_args.py`, `.temp_test_custom_attr.mjs` in pipeline root: purpose not checked.
