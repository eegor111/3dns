# 0011. Keys belong to no model; trees and meshes attach to them

Date: 2026-11-11

Narrows ADR 0003 (where keys come from). The rest of 0003 stands.

## Context

- ADR 0003 made `structures.json` the hub: own readable keys, pairs merged, trees point at keys.
- But keys are only born from Z-Anatomy meshes (`structures.py` reads anatomy nodes).
  A structure with no mesh (a brainstem nucleus, baroreceptors) can't get a key.
- Nuclei matter: the connectome and loops are more accurate on nuclei, drawn as schematic
  points or graph nodes rather than meshes.
- External IDs measured 2026-11-11, out of 2,041 keys: Wikidata 1,363, TA2 1,263, FMA 1,238,
  TA98 1,149, UBERON 776. No single external scheme covers everything.
- Wanted: the app still works with the 3D canvas turned off.

## Decision

1. **The key list is mine and original.** Not UBERON, not FMA, not Z-Anatomy. External IDs are
   columns on each row (the "passport" sources use to find each other), never the key.
2. **Any source can add keys**, not just Z-Anatomy: an ontology, a textbook, a model (HumMod).
   Append only, same rules as 0003.
3. **Meshes attach to keys, not the other way round.** Z-Anatomy is one mesh provider: its map says
   "this mesh draws this key". A key may have no mesh, one, or many.
4. **Sides: two levels.**
   - The superset key always exists (`vagus-nerve`): shared article, function, most links.
   - Sided keys (`vagus-nerve.left`, `vagus-nerve.right`) exist only when something is side-specific
     (e.g. right vagus mostly SA node, left mostly AV node). They are children of the superset key.
   - Sided keys are derived by rule (parent + `.left` / `.right`), never invented.
5. **Key list ≠ tree.** The key list is flat and hidden. Trees nest keys and are what the Explorer
   shows. Many trees share one key list: full anatomy, simple (kids), a textbook's table of contents,
   by function (a loop). Trees choose depth: the simple tree stops at `vagus-nerve`, the full tree
   can open into left and right.

## Consequences

- Easier: nuclei and schematic structures get real identities; everything keyed works without 3D;
  a second model only needs a mesh → key map.
- Harder: keys without meshes need another way to be shown (point, graph node, or not drawn).
- Open: which hierarchy seeds the spine tree long term (Z-Anatomy's folders today; TA2 or UBERON
  later; availability of TA2 as data not checked).
