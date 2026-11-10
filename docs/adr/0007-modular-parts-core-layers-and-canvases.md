# 0007. Modular parts: core layers, extension roles, shared canvases

Date: 2026-11-07

## Context

- **The goal:** use any part without being required to use any other. Turn things off to focus,
  and keep the code and the mental model untangled.
- **Today the features are self-contained islands.** Connectome and Circuits each bring their own
  data loading, 3D overlay, 2D canvas (two separate Cytoscape setups), panel and Inspector card.
  The two 2D views can't show each other's data.
- **Inspector cards exist** (Knowledge, Connectome, Circuits) but follow no shared shape. Hover
  behaves differently in each list. The activity bar order is hardcoded by extension name in
  `App.tsx` (known debt).
- **Time is coming:** circuits already step through disturbances; loops with equations are a
  direction (VISION §10, loop playback).

## Decision

1. **Modularity, within reason, not as a religion.** The test: turn an extension off and the rest
   still works and makes sense. Parts meet on the blackboard and through structure keys, never by
   importing each other (already enforced by lint). Real dependencies are allowed but declared
   (nerves need anatomy meshes, ADR 0006). Bend the rule where keeping it costs more than it buys.
2. **Three roles:**
   - **core:** shell, blackboard (selection, hover, marks, time), registry, the generic canvases;
     no domain knowledge;
   - **dataset extensions:** data, domain logic, declarations, Inspector cards; little UI of their own;
   - **view extensions:** generic ways to browse whatever datasets provide.
3. **Three core layers, filled by datasets:**

   | Layer | Answers | Place |
   | :--- | :--- | :--- |
   | Explorer | where is it, what's around it | left, pinned first |
   | Inspector | what is it, what's known | right, pinned first |
   | Dynamics | how it behaves over time | bottom panel or floating bar: transport (play, seek, speed), readouts, stimulus buttons |

   Pinning is a field on the panel contribution, not a list of names in core.
4. **Inspector card contract.** A card shows only when it has something for the selection. Its
   title and a footer link open its home panel or canvas (`opens`). Budget: the 3–5 most
   interesting rows, then "N more". Rows: hover highlights in 3D, click selects. Cards collapse,
   remembered per card. One shared hover action in core (highlight at once, x-ray after a rest),
   used by every list and graph.
5. **Canvases are viewers for a data shape**, not parts of a feature:
   - 3D: meshes plus overlays (points, paths, markers), one shared scene;
   - graph: nodes and edges (weight, direction, sign), one graph at a time, later composed;
   - text and table.
   A dataset may provide several shapes (the connectome: graph, 3D points and paths, a card).
   Datasets plug in layouts, styles and legends. Escape hatch: a dataset can still bring its own
   scene component or canvas when the shared one doesn't fit. Start by merging only what the two
   2D views already duplicate.
6. **Inside an extension:** `data` (load, types) → `logic` (pure functions) → `store` (state,
   actions) → `ui`. One direction only. Small extensions skip files they don't need. No MVC per
   extension; the system as a whole is the MVC (contract data + state / actions + blackboard /
   shared views).
7. **Dynamics, staged:** discrete stepping first (moved from Circuits into the Dynamics bar).
   Continuous simulation only with sourced, graded equations (each with a citation and evidence
   grade, in the dataset file and shown as "How this is simulated"), labelled as a model, not the
   body. First candidate: the baroreflex (a sigmoid pressure-to-heart-rate curve with threshold and
   saturation, plus a lag); users click stimuli and watch the threshold being crossed.

Rejected options:
- **MVC inside every extension.** Ceremony in React and Zustand; the roles matter more.
- **Each dataset brings its own canvases** (today). Duplicated code, and views that can't combine.
- **One do-everything canvas, no escape hatch.** Ends up doing everything badly.

## Consequences

- Easier: focus by turning parts off; a new dataset appears in every view at once; the Inspector
  becomes a sampler of everything known about a structure, and its links help users find
  the extensions.
- Harder: core needs the shared primitives first (marks, hover action, time channel); moving
  Connectome and Circuits onto shared canvases is real work.
- Builds on: ADR 0001 (microkernel, blackboard), 0002 (placement is metadata), 0003 (structure
  keys), 0006 (bundles, tiers).
- Open: bottom panel vs floating bar for Dynamics; whether several graphs can be composed (the
  meso-scale map); how much of the Explorer becomes a generic collection tree.
