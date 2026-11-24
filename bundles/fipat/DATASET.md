# FIPAT anatomical terminology (TA2 & TNA)

STEP_ORDER: fetch, build

## Monument

Anatomists from more than sixty countries have spent over a century agreeing on a single shared
vocabulary for every named part of the human body, from major organs down to sub-millimetre brain
nuclei. Through the Federative International Programme for Anatomical Terminology (FIPAT), those
official Latin and English hierarchies are published openly so medicine, teaching, and research can
point to the same structure by one unambiguous name and identifier.

- **Built from:** *Terminologia Anatomica*, 2nd edition (TA2 v2.07, whole human body) and *Terminologia Neuroanatomica* (TNA, IFAA partonomy tables for CNS, PNS, sensory organs, and cerebrospinal vessels)
- **People:** The International Federation of Associations of Anatomists (IFAA) and its Federative International Programme for Anatomical Terminology (FIPAT); TA2Viewer built with the Open Anatomy Project (Brigham and Women's Hospital)
- **Years:** Basle Nomina Anatomica 1895; TA98 1998; TNA 2017 (live IFAA tables ongoing); TA2 2019 (v2.07)
- **Scale:** Over seven thousand official whole-body terms in TA2 and over four thousand unique neuroanatomical entities in TNA, linked to Latin, English, synonyms, FMA, TA98, and scholarly footnotes
- **Links:** [IFAA / FIPAT](https://ifaa.net) · [TA2Viewer (Open Anatomy)](https://ta2viewer.openanatomy.org) · [IFAA TNA Tables (Fribourg)](https://ifaa.unifr.ch/Public/TNAEntryPage/auto/part/LAEN/) · [CC BY-ND 4.0](https://creativecommons.org/licenses/by-nd/4.0/)

## What the source contains

- **Terminologia Anatomica (TA2, v2.07):** the official whole-body hierarchy in Latin and English
  (including US and UK spellings where they differ), with synonyms, related terms, sex/inconstant
  markers, and scholarly explanatory notes. Includes five top-level vocabulary groups (general terms,
  reference planes, reference lines, body positions, movements) plus the full human body tree.
- **Terminologia Neuroanatomica (TNA, IFAA partonomy tables):** the deeper specialist nervous-system
  hierarchy across five chapters — central nervous system (`TAH5068`), peripheral nervous system
  (`TAH6322`), sensory organs (`TAH31761`), cerebrospinal arteries (`TAH10381`), and cerebrospinal
  veins (`TAH10382`) — carrying persistent IFAA **TAH** (*Terminologia Anatomica Humana*) entity
  UIDs, FMA IDs, TA98 codes, and primary (`F`) vs cross-reference (`T`) placements.

## What we took, and why

- **Both trees unaltered (format-converted only):** TA2 v2.07 and all five TNA chapters are converted
  to JSON with their full hierarchies and wording intact, respecting CC BY-ND 4.0 (Section 2(a)(4)
  permits format conversion and sharing whole sections without creating Adapted Material).
- **Canonical key split:**
  - `TNA:<uid>` (where `<uid>` is IFAA's persistent TAH entity UID) is canonical for the nervous
    system and sense organs.
  - `TA2:<id>` is canonical for the rest of the body, including cerebrospinal vessels.
  - Lateralized structures support `.l` and `.r` suffixes on canonical keys.
- **Deterministic crosswalk (`maps/crosswalk.tsv` → `aliases.json`):** links overlapping IDs between
  TA2's nervous/sensory chapters and TNA's CNS/PNS/sensory chapters, and between TNA's cerebrospinal
  vessels and TA2's cardiovascular chapter. Every tree node carries its pre-resolved canonical `key`
  for `O(1)` lookup in the app.
- **Tagging without deleting:**
  - TA2's general vocabulary roots (directions, planes, lines, positions, movements) stay in
    `ta2_tree.json` tagged `kind: "term"` so structure datasets skip them.
  - TNA's cytology and cell-type entries stay in `tna_tree.json` tagged `kind: "cell"` so gross
    structure maps skip them for now while keeping them ready for future cell-type keys.
- **Left out:** no entries are removed from TA2 v2.07 or the five TNA chapters. Stray non-TNA tables
  on IFAA's server (such as `TAH5062` and `TAH9611`) are not fetched.

## Outputs

- `public/data/fipat/ta2_tree.json`: unaltered TA2 v2.07 hierarchy and notes map, with canonical `key`
  and `kind` tags.
- `public/data/fipat/tna_tree.json`: unaltered five-chapter TNA hierarchy with FMA/TA98 references,
  canonical `key`, and `kind` tags.
- `public/data/fipat/aliases.json`: compact `alias_id → { canonical, match }` map generated from
  `bundles/fipat/maps/crosswalk.tsv`.
- `bundles/fipat/maps/crosswalk.tsv`: human-inspectable deterministic crosswalk table.
- `bundles/fipat/reports/build_report.json` and `bundles/fipat/reports/unmatched_crosswalk.tsv`:
  build counts and every unmatched or ambiguous entry for review.
- Counts live in `reports/build_report.json` and the generated Methods page.

## Version

- **TA2:** v2.07 from `ta2viewer.openanatomy.org/static/js/main.0f36751c.chunk.js` (retrieved 2026-11-18).
- **TNA:** IFAA live `P1F`/`P2F` LAEN partonomy tables (`TAH5068`, `TAH6322`, `TAH31761`, `TAH10381`,
  `TAH10382`), retrieved 2026-11-18.
- All 9 source files are pinned by SHA-256 checksums in `scripts/fetch.py` and cached locally under
  `.temp/source_cache/fipat/2026-11-18/` (not committed).

## Licences

- **Code (scripts):** same as the 3DNS repository (MIT intended).
- **FIPAT TA2 & TNA data:** [Creative Commons Attribution-NoDerivatives 4.0 International (CC BY-ND 4.0)](https://creativecommons.org/licenses/by-nd/4.0/).
  Credit: Federative International Programme for Anatomical Terminology (FIPAT), IFAA. Format
  converted to JSON without modification to content or hierarchy; no endorsement by FIPAT or IFAA is
  implied.
- **Crosswalk (`maps/crosswalk.tsv`, `aliases.json`):** factual ID-to-ID equivalence table generated
  by 3DNS scripts, kept separate from the FIPAT tree files.

## Requires

- None. FIPAT is the anchor bundle that other dataset bundles map onto.

## Rebuild

```
python bundles/fipat/scripts/fetch.py
python bundles/fipat/scripts/build.py
python pipeline/methods.py fipat
```

## Known gaps

- **Live TNA table licence notice:** the 2017 frozen TNA PDF publication is CC BY-ND 4.0; the live
  `ifaa.unifr.ch` work-in-progress `P1F`/`P2F` tables do not print the licence text on each page and
  should be confirmed directly with FIPAT.
- **Unmatched & ambiguous crosswalk tail:** deterministic matching skips ambiguous ties rather than
  guessing. Entries logged in `reports/unmatched_crosswalk.tsv` include genuinely TA2-only umbrella
  terms (e.g. *white matter*, *gray matter*), genuinely TNA-only arterial segments, and a small set
  of synonym/phrasing gaps awaiting review or `inputs/crosswalk_overrides.tsv` entries.
- **Cell-type heuristic:** `kind: "cell"` in TNA is assigned by deterministic term/subtree rules and
  has not yet been reviewed by a neuroanatomist.
- **UID naming:** `TNA:<uid>` uses IFAA's persistent TAH entity UIDs rather than sequential line
  numbers from the 2017 TNA PDF.
