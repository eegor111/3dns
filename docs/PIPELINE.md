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
| `connectome`            | `connectome.py`               | brain region graph + density variants        |
| `parse-hcp`             | `parse_hcp.py`                | white-matter tract bundles (HCP842 atlas)    |
| `pns`                   | `compile_pns.py`              | peripheral nerve bundles (from nerve meshes) |

Order on a fresh clone: `import` → `sync` → `connectome` → `parse-hcp` → `pns`.
(`parse-hcp` reads the connectome graph; `pns` reads the anatomy JSON.)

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
| `public/data/anatomy/<system>.json`                       | hierarchy per body system (7 files) | impo``rt                                         |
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
