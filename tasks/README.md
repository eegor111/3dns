# Tasks

Self-contained briefs, ready to hand to any AI assistant or contributor. Each file has the
background it needs; no earlier conversation is required.

Shared rules for every task:
- Don't commit to git; the maintainer commits.
- Don't launch the dev server or run browser tests; the maintainer tests in the app by hand.
- Checks: `npx tsc --noEmit -p tsconfig.app.json` passes; lint shows no new errors in touched files.
- Doc and ADR conventions (`docs/adr/README.md`, `docs/BUNDLES.md`) apply; current architecture lives in `docs/ARCHITECTURE.md`.

_(No active standalone task files right now; see `messageboard/board.md` and `docs/ARCHITECTURE.md` for current priorities.)_

## Proposed, not briefed yet

Rough backlog of ideas (maintainer's latest message always decides order):

1. **Search** — cross-dataset search across keys, labels, synonyms, and concepts (needs a design / ADR first).
2. **Visual layers / marks contract** — unified multi-entity colour/opacity/highlight layer in Core, folding static marks and simulation bindings together.
4. **Shared 2D graph canvas** — reusable Cytoscape capability for directed circuits, loops, and network subgraphs (ADR 0007 §5, ADR 0016).
5. ** Wikipedia & functional summaries** — extract relevant body sections + reader view instead of lead-only summaries; bring in sources that explain what a structure/network *does*, not only where it sits.
6. **Nervous-system-centric depth** — go deep on CNS/PNS and sense organs while keeping the rest of the body at overview grain.
7. **Subcortical & brainstem nuclei as 3D points** — bundles for MNI nucleus atlases (CIT168, Brainstem Navigator, Levinson 2023; licences to verify) aligned via shared landmarks onto the 3D body, rendered through a data-only overlay contract (marked "approximate position") so brainstem/hypothalamic control loops have visible nodes.
8. **Relabel schematic tracts** — explicitly mark rule-drawn tract/nerve curves as schematic rather than tractography.
9. **Friction detector, smallest version** — local rage-click / lag hints and opt-in counters (ADR 0010).
10. **Housekeeping** — `.gitignore` tracked `.pyc` files; clean upstream corrupted Z-Anatomy mesh names (`????????`, `?x`) and eyeball export defects (`bundles/zanatomy/DATASET.md`).
