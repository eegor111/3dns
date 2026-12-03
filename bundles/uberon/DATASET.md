# Uber-anatomy ontology (UBERON)

STEP_ORDER: fetch, build

## Monument

Comparative anatomists and bioinformaticians built UBERON so anatomical facts across humans, model organisms, cell atlases, and biomedical databases can point to the same body parts without translating species-specific names by hand. Its curated human view brings together plain-English anatomical definitions, `BFO:` / `RO:` structural relationships, and cross-references linking human terminology (FMA) to brain atlases (Allen Human Brain Atlas, NeuroNames), MeSH, and clinical vocabularies.

- **Built from:** UBERON `human-view.obo` and `uberon.sssom.tsv` (`v2026-11-05`), maintained by the Monarch Initiative and the OBO Foundry community
- **People:** Christopher J. Mungall, Melissa A. Haendel, Damien Goutte-Gattat, David Osumi-Sutherland, Nico Matentzoglu, and UBERON contributors
- **Years:** Launched 2009 (Mungall et al. *Genome Biology* 2012); ongoing monthly OBO releases (`v2026-11-05`)
- **Scale:** Over thirteen thousand human-relevant anatomical classes with curated textual definitions, typed mereological/developmental/supply links, and thousands of cross-ontology identifiers
- **Links:** [UBERON (`obophenotype/uberon`)](https://github.com/obophenotype/uberon) · [Release `v2026-11-05`](https://github.com/obophenotype/uberon/releases/tag/v2026-11-05) · [Mungall et al. 2012](https://doi.org/10.1186/gb-2012-13-1-r5) · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)

## What the source contains

- **`human-view.obo`:** OBO subset filtered to anatomical entities applicable to *Homo sapiens*, containing `UBERON:` classes (plus imported `CL:` cell types and `GO:`/`NCBITaxon:`/`COB:` terms), textual definitions, exact/related/broad/narrow synonyms, Latin names where annotated, `is_a` taxonomy, `[Typedef]`-backed `BFO:` / `RO:` / `BSPO:` relationships, and external cross-references (`FMA`, `HBA`, `DHBA`, `MeSH`, `NeuroNames`, `SCTID`, `NCIT`, `Wikipedia`).
- **`uberon.sssom.tsv`:** official OBO/SSSOM mapping table linking UBERON classes to `FMA:`, `HBA:`, `DHBA:`, `SCTID:`, `NCIT:`, and multi-species anatomy ontologies.

## What we took, and why

- **Strictly `UBERON:` classes in native IDs (ADR 0012, 0020):** extracted every non-obsolete `UBERON:<id>` class into `keys.json` with English names, Latin names, `EXACT` synonyms, definitions, `isA` parents, human-atlas subset tags (`human_reference_atlas`, `added_by_HRA`, `added_for_HCA`), and external IDs (`FMA`, `MESH`, `NeuroNames`, `HBA`, `DHBA`, `Wikipedia`). Imported `CL:` cell types and `GO:` processes were left out so cell and process ontologies stay their own bundles.
- **Canonical 1-hop `statements` (ADR 0016, 0018):** extracted `UBERON -> UBERON` relationships mapped via `[Typedef]` `BFO:` / `RO:` / `BSPO:` IDs, aligned inverse directions (`has_part` → flipped `part_of`, `innervated_by` → flipped `innervates`, `surrounds` → flipped `surrounded_by`) and symmetric pairs (`continuous_with`, `connected_to`, `adjacent_to`) with FMA's canonical verbs, and dropped `mutually_spatially_disjoint_with` / `has_no_connections_with` OWL reasoner axioms.
- **Human-scoped SSSOM passports:** filtered `uberon.sssom.tsv` (plus `human-view.obo` extra `FMA:` xrefs) to `FMA`, `HBA`, `DHBA`, `SCTID`, and `NCIT` only, preserving `close`/`broad`/`narrow` grades without upgrading them and dropping non-human model-organism ontologies.
- **Left out:** `CL:`, `GO:`, `NCBITaxon:`, `COB:` imported terms; non-human species xrefs (`ZFA`, `MA`, `EMAPA`, `FBbt`, `WBbt`, `XAO`, `TAO`); OWL disjointness axioms.

## Outputs

- `public/data/uberon/keys.json`: native `UBERON:<id>` class dictionary with definitions, synonyms, `isA` parents, subsets, and external IDs.
- `public/data/uberon/statements.tsv`: canonical 1-hop UBERON statements (`subject · predicate · object · source_predicate · knowledge_level · source`).
- `bundles/uberon/maps/passports.sssom.tsv`: human-scoped SSSOM passport table (`UBERON:` → `FMA:`, `HBA:`, `DHBA:`, `SCTID:`, `NCIT:`).
- `bundles/uberon/reports/build_report.json`: class/statement/passport counts plus a read-only FIPAT reach and Wikidata-vs-FMA cross-check report.
- Counts live in `bundles/uberon/reports/build_report.json` and the generated Methods page.

## Version

- **UBERON release:** `v2026-11-05` (`obophenotype/uberon` tag `v2026-11-05`), pinned by SHA-256 checksums in `scripts/fetch.py` under `.temp/source_cache/uberon/v2026-11-05/`.

## Licences

- **Code (`scripts/`):** MIT (same as the 3DNS repository, ADR 0019).
- **UBERON data (`keys.json`, `statements.tsv`):** [Creative Commons Attribution 3.0 Unported (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/), Uber-anatomy ontology / OBO Foundry; verbatim notice kept in `bundles/uberon/sources/LICENSE-UBERON`.
- **Crosswalk passports (`maps/passports.sssom.tsv`):** [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) factual ID equivalences (ADR 0019).

## Requires

- None. UBERON publishes native `UBERON:<id>` keys, statements, and passports; `build.py` optionally reads `public/data/fipat/` and `public/data/wikidata/` for its read-only coverage and cross-check report when present.

## Rebuild

```
python bundles/uberon/scripts/fetch.py
python bundles/uberon/scripts/build.py
python pipeline/methods.py uberon
```

## Known gaps

- **TNA neuroanatomical reach:** UBERON covers less than a third of IFAA's specialist TNA neuroanatomy terms (exact counts in `reports/build_report.json`), confirming ADR 0017's expectation that fine brain nuclei need FMA, NeuroNames, or later specialist atlases.
- **Cross-species exact mappings:** UBERON's `uberon.sssom.tsv` labels FMA/HBA/DHBA links as `semapv:crossSpeciesExactMatch`; they are treated as `skos:exactMatch` for human-scoped crosswalk clustering and marked `review: "unreviewed"`.
- **Wikidata vs. UBERON-FMA disagreements:** a small set of FIPAT keys have conflicting `UBERON:` targets between Wikidata (`P1554`) and UBERON's own `FMA:` cross-references (logged in `reports/build_report.json` and guarded by Core's crosswalk conflict checks).
- **Unsided UBERON terms:** UBERON stores general unsided terms; left/right distinctions attach at runtime via `.l`/`.r` suffixes in Core's crosswalk.
