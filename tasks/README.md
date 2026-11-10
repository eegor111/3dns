# Tasks

Self-contained briefs, ready to hand to any AI assistant or contributor. Each file has the
background it needs; no earlier conversation is required.

Shared rules for every task:
- Don't commit to git; the maintainer commits.
- Don't launch the dev server or run browser tests; the maintainer tests in the app by hand.
- Checks: `npx tsc --noEmit -p .` passes; lint shows no new errors in touched files (compare
  against `git show HEAD:<file>`).
- Doc and ADR conventions (`docs/adr/README.md`) are loose; follow them where sensible.

Both tasks below work in the same checkout and nothing is committed, so do them **one at a time**.

| Task | What | Why (ADR) |
| :--- | :--- | :--- |
| [chunk-rules-build](chunk-rules-build.md) | Bake chunk rules into the anatomy JSON at build time; the chunk editor edits the rules | 0003 rule 6, 0006 |
| [inspector-contract](inspector-contract.md) | Inspector card links, collapsible cards, pinned panels, one shared hover action | 0007 §3–4 |

## Proposed, not briefed yet

Rough order of value for v1 (see `docs/VISION.md` §0 gates):

1. **Search** — needs a design first (and probably an ADR).
2. **Knowledge coverage** — parent fallback, name variants, UBERON definitions, section excerpts.
3. **Code licence** — choose MIT or Apache-2.0, add `LICENSE` (ADR 0004 covers contributions only).
4. **Marks primitive** — highlight several entities at once (multi-mesh connectome regions only
   highlight their first mesh today).
5. **Circuits on structure keys** — like the connectome's `connectome_regions.json` (ADR 0003 §7).
6. **Shared graph canvas** — merge what the connectome and circuits 2D views duplicate (ADR 0007 §5).
7. **Z-Anatomy as the first bundle / model package** — folder regroup plus the smallest ADR 0005
   version (ADR 0006).
8. **Simplified tree** for the Explorer.
9. **Friction detector, smallest version** — rage clicks, lag check, two or three hints, local
   counters (ADR 0010).
10. **Reflex index pipeline** (ADR 0009).
11. **Relabel tracts as schematic** in the data files (they are drawn by rules, not tractography).
12. Housekeeping: gitignore the tracked `.pyc` files; the `????????` mesh name.
