# Wikidata anatomical identifiers

STEP_ORDER: map_structures, map_fma

## Monument

Wikidata is the open, public-domain knowledge graph maintained by thousands of volunteer editors and
biomedical curators worldwide. It serves as 3DNS's neutral bridge between official FIPAT terminology
and external biomedical ontologies like UBERON, FMA, and TA98.

- **Built from:** Wikidata SPARQL Query Service (`query.wikidata.org`) and English Wikipedia pageprops API
- **People:** Wikimedia Foundation, Wikidata editors, and Gene Wiki / anatomy ontology contributors
- **Years:** Launched 2012; continuously updated
- **Scale:** Thousands of anatomical items cross-linked across TA2 (`P7173`), FMA (`P1402`), UBERON (`P1554`), TA98 (`P1323`), and Wikipedia sitelinks
- **Links:** [Wikidata](https://www.wikidata.org) · [Wikidata Query Service](https://query.wikidata.org) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)

## What the source contains

- Structured public-domain entities (`Q…`) carrying multilingual labels, aliases, short English
  descriptions, English Wikipedia sitelinks, and external anatomy identifiers (`P7173` TA2, `P1402` FMA,
  `P1554` UBERON, `P1323` TA98).

## What we took, and why

- Deterministic mappings from all canonical FIPAT structures (`TNA:<uid>` and `TA2:<id>`, excluding TA2
  general vocabulary terms and TNA cytology rows) to their matching Wikidata item, short CC0 English
  description, and cross-referenced FMA/UBERON/TA2/TA98 IDs.
- Matched safest-first: direct `P7173` (TA2) → direct `P1402` (FMA) → exact anatomical-filtered English
  label/alias → exact non-redirect English Wikipedia title.
- Every FMA ID we ship (`public/data/fma/keys.json`) → the Wikidata item(s) carrying it as FMA ID
  (`P1402`), read straight from Wikidata. Reaches FMA structures FIPAT does not list; the crosswalk
  refuses ambiguous or conflicting rows on its own.
- **Left out:** non-anatomical Wikidata items, statements beyond external IDs and short descriptions,
  and unverified fuzzy guesses.

## Outputs

- `bundles/wikidata/maps/structures.sssom.tsv`: SSSOM mapping table from `TNA:` / `TA2:` to `wikidata:Q…`
  and chained FMA/UBERON/TA98/TA2 IDs.
- `public/data/wikidata/structures.json`: compact app lookup keyed by canonical FIPAT ID.
- `bundles/wikidata/reports/map_structures_report.json`: match counts by namespace, method, and ID type.
- `bundles/wikidata/maps/fma.sssom.tsv`: SSSOM table `FMA:` → `wikidata:Q…` (Wikidata `P1402`);
  `object_label` is the English Wikipedia title when the item has one (empty otherwise).
- `bundles/wikidata/reports/map_fma_report.json`: row counts, items with an English article, many-to-one cases.

## Version

Live Wikidata SPARQL queries cached locally under `.temp/source_cache/` by `pipeline/lib/wiki_client.py`
(mapping date recorded in `maps/structures.sssom.tsv`).

## Licences

- **Code (scripts):** same as the 3DNS repository (MIT intended).
- **Data:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/) (Wikidata).

## Requires

- `fipat`: canonical FIPAT trees and crosswalk (`public/data/fipat/{tna_tree.json, ta2_tree.json, aliases.json}`).

## Rebuild

```
python bundles/wikidata/scripts/map_structures.py
python bundles/wikidata/scripts/map_fma.py
python pipeline/methods.py wikidata
```

## Known gaps

- All automated matches carry `review: "unreviewed"` until checked by contributors.
- Toss-up ties (multiple Wikidata items sharing an ID or label) are recorded in the `comment` column
  of `maps/structures.sssom.tsv`.
- Fine histological TNA sub-terms and TA2 section headings often have no Wikidata item and remain unmatched.
