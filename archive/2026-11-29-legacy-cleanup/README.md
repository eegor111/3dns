# Legacy Cleanup (2026-11-29)

Retired leftovers moved out of active folders so future contributors and AI agents aren't misled by pre-bundle or pre-FIPAT paths:

- `openstax-BUNDLE.md` — pre-bundle note from `extensions/datasets/openstax/BUNDLE.md` (superseded by `bundles/openstax/DATASET.md`).
- `wiki_match.py` — unused copy of the old `structures.json` matcher from `pipeline/lib/wiki_match.py` (superseded by `bundles/wikidata/` and `bundles/wikipedia/`).
- `structure_overrides.json` — old slug overrides from `bundles/zanatomy/inputs/` (`structures.py`), superseded by `bundles/zanatomy/inputs/fipat_overrides.tsv`.
- `openstax-extension-task.md` — completed M1–M7 task brief from `tasks/openstax-extension.md`.
- `public-data-connectome/` — old `public/data/connectome/` graph variants (`connectome_p0..p99.json`, superseded by `public/data/enigma/`) and currently unused tract/nerve/neuromodulation JSONs.
