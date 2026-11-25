# OpenStax Anatomy and Physiology 2e

STEP_ORDER: fetch_openstax, link_openstax, link_openstax_ai

## Monument

A complete, peer-reviewed university anatomy and physiology textbook written by faculty and published
free for students worldwide by Rice University's OpenStax initiative. Linking its prose directly to
canonical anatomical keys lets learners jump straight from any 3D structure or FIPAT entry to the
exact textbook paragraph explaining how it works.

- **Built from:** *Anatomy and Physiology 2e* CNXML source repository (`openstax/osbooks-anatomy-physiology`)
- **People:** J. Gordon Betts, Kelly A. Young, James A. Wise, Eddie Johnson, Brandon Poe, Dean H. Kruse, Oksana Korol, Jody E. Johnson, Mark Womble, Peter DeSaix, and OpenStax (Rice University)
- **Years:** 1st edition 2013; 2nd edition 2022 (ongoing open updates)
- **Scale:** Six units, 28 chapters, and nearly 200 sections covering gross anatomy, physiology, glossary terms, and review exercises
- **Links:** [OpenStax A&P 2e](https://openstax.org/details/books/anatomy-and-physiology-2e) · [GitHub CNXML source](https://github.com/openstax/osbooks-anatomy-physiology) · [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)

## What the source contains

- Full CNXML textbook chapters: headings, paragraphs, notes, lists, tables, equations, figure captions,
  section glossaries, learning objectives, review problems, and a book-wide subject index.

## What we took, and why

- Every section parsed into structured lazy-loadable JSON (`public/data/text/openstax/sections/*.json`)
  plus table of contents (`toc.json`) and book index (`index.json`), preserving exact text and wording.
- Deterministic Pass A (`scripts/link_openstax.py`) links textbook mentions against canonical FIPAT
  structure keys (`TNA:` / `TA2:`) and endogenous substances (`public/data/substances.json`).
- Frozen AI Pass B (`inputs/pass_b_2026-11-12.json`, Gemini 3.8 Flash, 2026-11-12) cross-checks Pass A
  via `scripts/link_openstax_ai.py --compare --apply`, publishing verified links and disagreement flags.
- **Left out:** textbook figure image files (not bundled yet; captions are kept).

## Outputs

- `public/data/text/openstax/{toc.json, index.json, sections/*.json, LICENSE}`: structured textbook text.
- `public/data/text/openstax/links.json`: verified Pass A+B structure, substance, and topic mentions keyed by canonical FIPAT IDs.
- `public/data/text/openstax/pass_b_flags.json`: machine-discrepancy review flags for Pass A vs Pass B.
- `bundles/openstax/reports/`: Pass A link coverage and Pass A vs B comparison reports.

## Version

Pinned to `openstax/osbooks-anatomy-physiology` commit `5ae32b3f4bc24ed003e91dc38bf47dba80751044`,
cached locally under `.temp/source_cache/`.

## Licences

- **Code (scripts):** same as the 3DNS repository (MIT intended).
- **Textbook content:** [Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International (CC BY-NC-SA 4.0)](https://creativecommons.org/licenses/by-nc-sa/4.0/),
  verbatim `LICENSE` shipped in `public/data/text/openstax/LICENSE`.

## Requires

- `fipat`: canonical FIPAT trees (`public/data/fipat/{tna_tree.json, ta2_tree.json}`).
- Optional: `wikidata` (`bundles/wikidata/maps/structures.sssom.tsv` for exact Wikipedia title synonyms)
  and `zanatomy` (`bundles/zanatomy/maps/nodes_to_fipat.tsv` for translating frozen 2026-11-12 Pass B legacy keys).

## Rebuild

```
npm run openstax
npm run openstax:link
python bundles/openstax/scripts/link_openstax_ai.py --compare bundles/openstax/inputs/pass_b_2026-11-12.json --apply
python pipeline/methods.py openstax
```

## Known gaps

- Frozen Pass B (`inputs/pass_b_2026-11-12.json`) was originally run against Z-Anatomy's ~2,041 structures
  and translated deterministically onto canonical FIPAT keys; Pass A matches on FIPAT-only structures
  outside that set remain flagged as `A-only` in `pass_b_flags.json` until a fresh Pass B run covers
  the full FIPAT vocabulary.
- Textbook figures are referenced by caption only (no images shipped yet).
