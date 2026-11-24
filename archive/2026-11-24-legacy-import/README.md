# Legacy `.zanatomy_import` archive (2026-11-24)

Retired scripts and old reports moved out of `.zanatomy_import/` when the data pipeline was
consolidated under core `pipeline/` and per-dataset `bundles/<name>/`.

Where active scripts moved:
- Shared terminal UI & Wikimedia helpers: `pipeline/ui/`, `pipeline/lib/`
- Main bundle runner & docs generator: `pipeline/run.py`, `pipeline/methods.py`
- Z-Anatomy Blender pipeline & inputs: `bundles/zanatomy/scripts/`, `bundles/zanatomy/inputs/`
- OpenStax scripts & reports: `bundles/openstax/scripts/`, `bundles/openstax/reports/`
- ENIGMA connectome (replaced `connectome.py`, `download_connectome_data.py`, `parse_hcp.py`): `bundles/enigma/`
- Wikipedia & Wikidata (replaced `fetch_wikipedia.py`, `match_sources.py`): `bundles/wikipedia/`, `bundles/wikidata/`

Large cached upstream files from `.zanatomy_import/sources/` were moved to
`.temp/source_cache/legacy_zanatomy_import/` (gitignored).
