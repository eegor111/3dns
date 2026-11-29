# 0017. FIPAT is the dictionary; ontologies give structure

Date: 2026-11-29

Builds on ADR 0015 (anchors, crosswalk), 0016 (links between keys). Narrows 0011 point 5 (which trees
the Explorer shows).

## Context

- FIPAT (TA2, TNA) is a terminology: official IDs, Latin and English names, synonyms, arranged in a
  tree built for looking terms up. Its "under" mixes part of, kind of and landmarks.
- Anatomy ontologies (FMA, UBERON) have named relations but labels, coverage and splits of their own.
  FIPAT TA2 rows already carry FMA IDs; UBERON points at FMA.
- FMA's relations (from memory, to verify): is a; part of (regional / constitutional / systemic);
  branch of; tributary of; member of; nerve supply, arterial supply, venous and lymphatic drainage;
  continuous with, attaches to, bounded by, adjacent to.
- Merging two ontologies into one tree hides their differences: a row has one parent, and their
  parents, left/right splits and depth differ.
- TA2 also holds concepts, not structures (reference planes and lines, body positions, movements;
  the 95 roots tagged `kind: "term"`). They show greyed in the Explorer today.

## Decision

1. **FIPAT is the dictionary.** It gives the objects and their official names (Latin, English,
   synonyms). One global setting, "Names: English / Latin", picks the language everywhere.
2. **Ontologies give the structure.** Their links (part of, branch of, supplies, …) build trees and
   webs, in their own IDs, translated onto FIPAT keys by the crosswalk (SSSOM, 0015). Nodes with no
   FIPAT match keep the ontology's label, visibly marked.
3. **Crosswalk order: FMA first, then UBERON through FMA.** FIPAT → FMA is given by FIPAT itself;
   UBERON chains through it (exact + exact = exact; close + anything = close).
4. **Explorer: one tree, one arrangement at a time.** A source picker, and under it, only when a
   source offers more than one, an "Arranged by" switch: Parts, Branches, Tributaries. Every line
   shows its relation (line style + tooltip, never colour alone). Trees from different sources are
   never merged; comparing means switching. FIPAT's own trees stay as "official lists".
5. **Kinds (is a) are a filter, not a tree.** "Show all cranial nerves": lit in 3D, listed, and
   available to narrow any tree.
6. **Inspector breadcrumbs, one line per arrangement** (Parts, Branches, Kind). A structure crumb
   selects it; a kind crumb runs the filter; "show in Explorer" opens that tree at that spot.
7. **Web relations live in the Inspector, both directions.** "Nerve supply: mandibular nerve" on a
   muscle, "Supplies: masseter, …" on the nerve. Hover lights, click hops (selects), "show all" lights
   the whole territory in 3D.
8. **Disagreements are marks, not structure.** A row may carry "UBERON places this under X"; the
   Inspector's Parts section lists every source's parent side by side (0016).
9. **Terms are keys of kind "term".** Planes, lines, positions and movements are first-class keys: the
   Wikipedia feeder covers them, the UI uses them (camera view names), and planes can be drawn in 3D.

Rejected options:
- **One merged ontology tree.** Picks one parent per row and throws the other source away.
- **Kinds as a browsing tree.** FMA's is-a tree starts with abstract classes nobody browses.
- **FIPAT's tree as the reasoning spine.** Built for lookup; its "under" is not one relation.

## Consequences

- Easier: official names everywhere, honest structure from ontologies, nerve branches and supply
  territories as teaching views, terms with articles and 3D planes.
- Harder: crosswalk and coverage scripts first; the Explorer gets the arrangement switch and line
  styles; the Inspector gets breadcrumb lines and relation sections.
- To do: crosswalk (FIPAT ↔ FMA ↔ UBERON) and coverage report; FMA and UBERON links files.
- Open: FMA licence; how complete FMA's supply data is; TNA reach of either ontology; whether the
  Z-Anatomy tree stays outside dev builds.
