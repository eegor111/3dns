# Foundational Model of Anatomy (FMA)

STEP_ORDER: fetch, build

## Monument

Anatomists and biomedical informaticians at the University of Washington spent nearly three decades turning classical textbook anatomy into a formal, machine-readable ontology of the human body. Rather than leaving structures in an untyped list, the FMA distinguishes *kinds* (`is a`), *parts* (`regional`, `constitutional`, `systemic`), *branches* and *tributaries*, *nerve and blood supply*, *lymphatic drainage*, *muscle attachments*, and *neural pathways* across more than one hundred thousand anatomical classes.

- **Built from:** The Foundational Model of Anatomy Ontology (`fma.owl` and `puns/pun_fma.owl`, v5.1.0), originally developed from *Terminologia Anatomica* (TA98), Gray's Anatomy, and peer-reviewed anatomical literature
- **People:** Cornelius Rosse, Jose L. V. Mejino Jr., Augusto V. Agoncillo, Landon T. Detwiler, James F. Brinkley, Linda Shapiro, and the Structural Informatics Group (University of Washington)
- **Years:** Digital Anatomist 1994; FMA v1–v5.0.0 (2003–2026); EL-coherent v5.1.0 (2026)
- **Scale:** Over 104,000 anatomical classes (from whole organ systems down to microscopic cell components and named left/right structures) linked by typed structural, vascular, neural, and spatial relationships
- **Links:** [UW-SIG FMA Release 5.1.0](http://sig.biostr.washington.edu/share/downloads/fma/release/5.1.0/) · [UW-SIG GitHub (`uw-sig/FMA`)](https://github.com/uw-sig/FMA/releases/tag/5.1.0) · [FMA Project Page](http://si.washington.edu/info-books/project-details/foundational-model-of-anatomy/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

## What the source contains

- **Class taxonomy (`owl:Class`, `rdfs:subClassOf`):** over 104,000 human anatomical entities with `FMAID`, English preferred names, synonyms, definitions, `is_a` parents, explicit `laterality` restrictions where stated, and `owl:Axiom` annotations carrying Latin equivalents (`language = Latin`) and `TA_ID` (`TA98`) cross-references.
- **Typed anatomical relationships (`owl:Restriction` + `puns/pun_fma.owl`):** partonomies (`regional_part`, `constitutional_part`, `systemic_part`, `part`, `related_part`), vascular and neural trees (`branch`, `tributary`), innervation and supply (`nerve_supply`, `arterial_supply`, `venous_drainage`, `lymphatic_drainage`, `drains_into`, `segmental_supply`), neural/lymphatic pathways (`afferent_to`, `efferent_to`, `sends_output_to`, `receives_input_from`, `projects_to`, `projects_from`), musculoskeletal attachments (`attaches_to`, `has_origin`, `has_insertion`, `articulates_with`), spatial containment/continuity/boundaries (`contained_in`, `continuous_with`, `bounds`, `surrounded_by`, `adjacent_to`), and developmental lineages (`develops_from`, `derives_from`).
- **Auxiliary annotations:** curation timestamps, editor names, and sparse atlas annotations (`RadLex_ID`, `Talairach`, `DK__Freesurfer_`, `AAL`, `Neurolex`, `JHU_DTI-81`).

## What we took, and why

- **Native `FMA:<id>` keys (ADR 0020):** kept FMA's own identifiers (`fma0323583` normalized to `FMA:323583` to match `FMAID`, FIPAT TNA, and Wikidata) along with English preferred names, Latin equivalents, synonyms, definitions, `is_a` parents, and explicit `laterality` restrictions. Never pre-translated onto FIPAT keys at build time.
- **Canonical 1-hop `statements` (ADR 0016, 0018):** merged `<owl:Restriction>` and `puns/pun_fma.owl` object triples, dropped self-loops, folded exact inverse pairs (`regional_part` → flipped `regional_part_of`, `nerve_supply` → flipped `nerve_supply_of`, etc.) and symmetric pairs (`continuous_with`, `articulates_with`, `connected_to`) into one canonical direction, and mapped predicates to verified OBO Relation Ontology (`BFO:` / `RO:`) IDs where an exact equivalent exists (or `FMA_REL:` otherwise), preserving `source_predicate`.
- **External ID passports:** extracted `TA98` (`fma:TA_ID`) and `RadLex_ID` links into an SSSOM table (`maps/passports.sssom.tsv`) for Core's crosswalk compiler.
- **Left out:** OWL editorial provenance axioms (`author`, `authority`, modification dates), metaclass/partition bookkeeping (`attributed_part`, `partition`, `dimension`, `physical_state`), non-anatomical literals, and `pun_fma.owl` duplicate inverse edges.

## Outputs

- `public/data/fma/keys.json`: native `FMA:<id>` dictionary with English/Latin labels, synonyms, definitions, direct `isA` parents, explicit `laterality`, and `TA98` / `RadLex` / `Neurolex` IDs.
- `public/data/fma/statements.tsv`: deduplicated 1-hop anatomical statements (`subject · predicate · object · source_predicate · knowledge_level · source`) in native `FMA:<id>` identifiers.
- `bundles/fma/maps/passports.sssom.tsv`: SSSOM passport mapping from `FMA:<id>` to `TA98:` and `RADLEX:` IDs.
- `bundles/fma/reports/build_report.json`: build counts, skipped properties, and a read-only coverage & supply diagnostic against FIPAT (`TA2` / `TNA`) and Wikidata.
- Counts live in `bundles/fma/reports/build_report.json` and the generated Methods page.

## Version

- **FMA release:** v5.1.0 (`uw-sig/FMA` tag `5.1.0`, commit `c6f70808ba2859b88cb0b8362c34fa9017c6f96a`, synced 2026-05-22), retrieved from `http://sig.biostr.washington.edu/share/downloads/fma/release/5.1.0/fma.zip` and pinned by SHA-256 in `scripts/fetch.py` under `.temp/source_cache/fma/5.1.0/`.

## Licences

- **Code (`scripts/`):** MIT (same as the 3DNS repository, ADR 0019).
- **FMA v5.1.0 data (`keys.json`, `statements.tsv`):** [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/), University of Washington Structural Informatics Group; verbatim notice kept in `bundles/fma/sources/LICENSE-FMA`.
- **Crosswalk passports (`maps/passports.sssom.tsv`):** [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) factual ID equivalences (ADR 0019).

## Requires

- None. FMA publishes native `FMA:<id>` keys, statements, and passports; `build.py` optionally reads `public/data/fipat/` and `public/data/wikidata/` for its read-only coverage report when present.

## Rebuild

```
python bundles/fma/scripts/fetch.py
python bundles/fma/scripts/build.py
python pipeline/methods.py fma
```

## Known gaps

- **Laterality coverage:** explicit `fma:laterality` restrictions appear on only a small subset of FMA's bilateral classes; most left/right classes carry side in their label (`Left …` / `Right …`) rather than a formal OWL restriction, so Core's `.l`/`.r` crosswalk will need careful label/parent checks rather than relying on `laterality` alone.
- **Supply & pathway completeness:** FMA's vascular, innervation, and CNS projection properties vary by body system (measured in `reports/build_report.json`); missing edges reflect omissions in FMA, not absence of anatomy.
- **TNA neuroanatomical reach:** fine subcortical and brainstem sub-nuclei in IFAA's live TNA tables often lack FMA counterparts and will need UBERON/NeuroNames or later ontology additions.
- **Unreviewed crosswalk links:** `TA_ID` and `RadLex_ID` annotations come directly from FMA v5.1.0 and carry `review: "unreviewed"` in `maps/passports.sssom.tsv`.
