# 0008. Superimposing data goes through shared references

Date: 2026-11-07

## Context

- **Superimposing is weirdly useful:** the connectome drawn inside the 3D brain and in the 2D
  graph at once, hover synced between them, cards linking both. It is also where modular parts
  (ADR 0007) entangle most easily.
- **Two things must line up:** identity (this region *is* that anatomy) and space (this point
  sits *there*).
- **Identity is already solved for the connectome:** it maps to structure keys
  (`connectome_regions.json`, ADR 0003 §7).
- **Space is not:** connectome region centres, fallback positions and tract curves are stored in
  Z-Anatomy metres, via a hand-set MNI offset in `parse_hcp.py`. They only fit this one model.

## Decision

1. **Datasets point at shared references, never at each other:**
   - identity → structure keys (the hub);
   - space → a reference coordinate space (MNI for the brain; others when needed).
   Bridges then grow as N + M (each dataset and each model maps once to the reference), not
   N × M (every pair).
2. **Bridges are pre-production inputs** (ADR 0006), owned by the dataset that wants to be
   superimposed: its map to structure keys, its coordinates in a reference space. A model
   package declares its own transform into each reference space it supports.
3. **The live app only combines what is loaded.** Combination features (an overlay, synced
   hover, a linking card) appear when both ends are present. Turning one part off removes the
   combination, not the other part. Modular in design, cross-compatible in use.
4. **Staged:** keep Z-Anatomy coordinates while there is one model. When a second model
   arrives, store brain data in MNI and give each model package an MNI transform.

Rejected options:
- **Pairwise bridges** (connectome ↔ Z-Anatomy, connectome ↔ next model, …). Grow with every
  combination; each new model would break every overlay.
- **Overlays that assume the other part is loaded.** Breaks ADR 0007's test: turn one part off
  and the rest still works.

## Consequences

- Easier: a new model gets every overlay that uses a shared reference; a new dataset appears on
  every model; the entanglement lives in a few declared files, not in code.
- Harder: a dataset must be converted into a reference space at build time; models need a
  measured alignment, not just a guessed offset.
- Debt: connectome, tracts and nerve paths are in Z-Anatomy coordinates (fine until a second
  model).
- Open: which reference space for the rest of the body (no MNI equivalent); how an alignment's
  accuracy is measured and shown.
