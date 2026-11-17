# Tasks

Self-contained briefs, ready to hand to any AI assistant or contributor. Each file has the
background it needs; no earlier conversation is required.

Shared rules for every task:
- Don't commit to git; the maintainer commits.
- Don't launch the dev server or run browser tests; the maintainer tests in the app by hand.
- Checks: `npx tsc --noEmit -p .` passes; lint shows no new errors in touched files (compare
  against `git show HEAD:<file>`).
- Doc and ADR conventions (`docs/adr/README.md`) are loose; follow them where sensible.

Tasks change the same checkout and nothing is committed: do them **one at a time, in order**.

| Task | Kind | What | Why |
| :--- | :--- | :--- | :--- |
| [openstax-extension](openstax-extension.md) | code, 1st (M1–M7 done; M6 Pass B `Gemini 3.8 Flash (High)`, 2026-11-12 applied) | The whole OpenStax book, words linked to the body, search, AI cross-check, lesson → dynamics backlog | North Star, ADR 0012 |

## Proposed, not briefed yet

Rough order of value:

0. **Reasons on structure overrides** — give each `structure_overrides.json` entry a reason, evidence and date (ADR 0014 rule 6).

1. **Search** — needs a design first (and probably an ADR).
2. **Knowledge coverage** — name variants (the 551 structures with no Wikidata match), UBERON definitions, section excerpts. (Parent fallback done 2026-11-17: the Wikipedia card shows the nearest group's article, labelled.)
3. **Code licence** — choose MIT or Apache-2.0, add `LICENSE` (ADR 0004 covers contributions only).
4. **Marks primitive** — highlight several entities at once (multi-mesh connectome regions only
   highlight their first mesh today).
5. **Future loop extensions on structure keys** — like the connectome's `connectome_regions.json` (ADR 0003 §7).
6. **Shared graph canvas** — extract a reusable 2D graph canvas from connectome for future loop views (ADR 0007 §5).
7. **Z-Anatomy as the first bundle / model package** — folder regroup plus the smallest ADR 0005
   version (ADR 0006).
8. **Simplified tree** for the Explorer.
9. **Friction detector, smallest version** — rage clicks, lag check, two or three hints, local
   counters (ADR 0010).
10. **Reflex index pipeline** (ADR 0009).
11. **Relabel tracts as schematic** in the data files (they are drawn by rules, not tractography).
12. Housekeeping: gitignore the tracked `.pyc` files; the `????????` mesh name.
13. **What a part does, not just what it is** (noted 2026-11-17) — Wikipedia leads say little about
    function (e.g. what a brain network does). Find a source that explains function, brain first.
14. **Scope: nervous-system centric** (noted 2026-11-17) — go deep on the nervous system, keep the
    rest of the body at overview level. Decide what that means for datasets and Inspector cards.
15. **Nuclei as points inside their parent mesh** (noted 2026-11-17) — nuclei are where control loops
    close (baroreflex in brainstem nuclei, hypothalamus, thalamus, basal ganglia, neuromodulator
    sources: VTA, locus coeruleus, raphe). Z-Anatomy lacks most of them (hypothalamic and thalamic
    nuclei, locus coeruleus, raphe, VTA, nucleus of the solitary tract).
    - Coordinates from MNI atlases, one bundle each: CIT168 (Pauli et al. 2018: accumbens, VTA,
      substantia nigra, hypothalamus, habenula…), Brainstem Navigator (31 brainstem nuclei),
      limbic brainstem atlas (Levinson et al. 2023: LC, VTA, PAG, dorsal raphe, NTS). Licences of the
      atlas files unchecked.
    - Key step: an MNI → Z-Anatomy alignment, fitted from landmarks both have (caudate, putamen,
      thalamus, red nucleus centroids), documented and replicable. Also replaces the hand-typed
      CANONICAL_MNI_FALLBACK coordinates in bundles/enigma/scripts/build.py.
    - Show as small labelled points inside the parent mesh, marked "approximate position"; nuclei
      get structure keys of their own.
