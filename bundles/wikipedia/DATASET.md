# English Wikipedia anatomy summaries

STEP_ORDER: build

## Monument

English Wikipedia is the largest collaboratively written reference work in history, maintained by
volunteer editors, clinicians, and educators under an open share-alike licence. Anchoring its articles
to canonical FIPAT identifiers gives learners quick, plain-language anatomical orientation alongside
exact revision links back to the source article.

- **Built from:** English Wikipedia Action API (`en.wikipedia.org/w/api.php`, TextExtracts & Revisions)
- **People:** English Wikipedia volunteer editors and WikiProject Anatomy contributors
- **Years:** Launched 2001; exact article revision IDs (`oldid`) pinned per extract
- **Scale:** Thousands of anatomical articles, redirects, and section links covering whole-body and neuroanatomical structures
- **Links:** [English Wikipedia](https://en.wikipedia.org) · [WikiProject Anatomy](https://en.wikipedia.org/wiki/Wikipedia:WikiProject_Anatomy) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

## What the source contains

- Full encyclopedia articles, redirect tables, section anchors, and exact revision histories for
  anatomical structures across the human body.

## What we took, and why

- Canonical FIPAT key (`TNA:<uid>` / `TA2:<id>`) → English Wikipedia article, redirect, or section link
  (`links.json` and `maps/structures_links.tsv`), found via Wikidata English sitelinks first and
  anatomical-filtered title lookup second.
- Plain-text article lead extracts keyed by article title (`texts.json`) with exact `pageid` and
  `revid` (`oldid`) so every excerpt links back to the exact CC BY-SA 4.0 version copied.
- **Left out:** article wikitext markup, references/citations, images, and full article bodies (planned
  for a future section-level reader redesign).

## Outputs

- `bundles/wikipedia/maps/structures_links.tsv`: FIPAT key → Wikipedia article title, kind, and section.
- `public/data/wikipedia/links.json`: compact app link lookup keyed by canonical FIPAT ID.
- `public/data/wikipedia/texts.json`: plain-text lead extracts keyed by article title (CC BY-SA 4.0).
- `bundles/wikipedia/reports/build_report.json`: coverage counts by namespace and link kind.

## Version

Fetched via the English Wikipedia Action API and cached locally under `.temp/source_cache/` by
`pipeline/lib/wiki_client.py`; every entry in `public/data/wikipedia/texts.json` pins its exact `revid`
and retrieval date.

## Licences

- **Code (scripts):** same as the 3DNS repository (MIT intended).
- **Title links (`structures_links.tsv`, `links.json`):** CC0 1.0 (factual title mappings).
- **Article texts (`texts.json`):** [Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)](https://creativecommons.org/licenses/by-sa/4.0/),
  with per-article `oldid` attribution link.

## Requires

- `fipat`: canonical FIPAT trees (`public/data/fipat/{tna_tree.json, ta2_tree.json}`).
- `wikidata`: `bundles/wikidata/maps/structures.sssom.tsv` for Wikidata QID sitelink resolution.

## Rebuild

```
python bundles/wikipedia/scripts/build.py
python pipeline/methods.py wikipedia
```

## Known gaps

- Currently stores lead sections only (`exintro=1`); future redesign will extract relevant body sections
  and provide a dedicated reader view.
- Section redirects (`kind: "section"`) link out without pulling lead text, since a broader article's
  lead is not about the specific sub-structure.
- Automated title matches are unreviewed.
