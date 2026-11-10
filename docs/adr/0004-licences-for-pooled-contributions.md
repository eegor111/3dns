# 0004. Licences chosen for pooled expert contributions

Date: 2026-11-07

## Context

The goal: become relevant enough that domain experts contribute to **one** version, so
3DNS becomes a multidisciplinary group project instead of a solo one. Combining
knowledge from many fields is the whole game.

- **Most contributors will add knowledge, not code:** corrections, summaries,
  circuits, evidence grades, reviews. Only a handful will write code.
- **The licence is a minor lever.** Pooled communities exist under every licence type:
  Wikipedia and OpenStreetMap (share-alike), Blender and Linux (GPL), Python and React (permissive).
- **GPLv3 was considered.** It doesn't cover hosted versions (and web is the main one).
  It may put off extension authors and institutions.
- **Knowledge is already share-alike.** Z-Anatomy meshes and Wikipedia text are CC BY-SA
  (ADR 0003), so the content can't be locked up, whatever licence the code has.

## Decision

1. **Code: permissive.** MIT or Apache-2.0, picked before the repo goes public. This is the
   academic norm (napari, MNE-Python and 3D Slicer are BSD-style). University legal offices
   and companies approve it without friction.
2. **Knowledge: CC BY-SA 4.0.** This covers summaries, circuits, grades and expert text.
   Experts give more freely when no one can take their work private.
3. **`structures.json`: CC0**, so the ID mapping spreads and other projects link in.
4. **Non-commercial parts** (inner ear, kidney) are tagged in the data, so a build can drop them.
5. **Build the hooks now, open contributions later** (v1 excludes them, VISION §0):
   credit fields, review status, sources on everything.

What actually makes experts contribute, most important first:
1. **They use it first.** Professors contribute to what they teach with, hence the v1 gates.
2. **Credit they can cite:** named authorship per structure or circuit, `CITATION.cff`,
   a Zenodo DOI per release, later a data paper with contributors as co-authors.
3. **Contributing without git:** an in-app "suggest a correction" that feeds a review queue
   (the dev/review mode grows into this).
4. **Rigour they'd sign:** sourcing and evidence grading are the recruiting pitch.
5. **One obvious home:** a canonical hosted site, one data repo, and a short
   "who decides" governance page. No licence provides this.

## Consequences

- Easier: institutions adopt without legal review; experts' work stays public; other
  projects reuse the ID mapping.
- Accepted: anyone may ship a closed fork of the viewer code. The knowledge stays
  share-alike, and the canonical home is what draws people.
- Changing the licence later needs every contributor's consent unless they signed a contributor agreement, so the
  choice should be settled before accepting outside code.
- Supersedes the "deferred" code-licence note in the vault (Technical Standards §4).
- Open: MIT vs Apache-2.0; keep or exclude the NC parts; governance; credit model.
- Not legal advice. Licence texts and CC's FAQ are the reference.
