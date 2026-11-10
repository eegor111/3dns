# 0009. Seed each dataset with its best-established items, in absolute units

Date: 2026-11-08

## Context

- **Reflexes are the smallest complete loop** (receptor → afferent → centre → efferent →
  effector), the same roles as the circuits schema. They are the natural first loops.
- **No official rule says what is a reflex.** Gene Ontology and MeSH give working definitions
  (involuntary, stimulus-triggered, carried by an arc); the edges are debated (conditioned
  reflexes, axon and enteric reflexes, yawning, clinical signs, primitive reflexes).
- **An index is scriptable, arcs are not.** Wikidata has 108 items classed as reflexes (84 with
  an English article, 63 with MeSH tree codes, 11 with GO IDs), mixed with signs, behaviours,
  animal-only reflexes and junk. None has structured arc data; arcs live in textbook tables.
- **Comparing loops needs absolute units.** Circuit steps today only say `speed: ms | s | min | h`.
- **Datasets differ wildly in how settled their items are,** from textbook-stable reflex arcs to
  contested higher circuits.

## Decision

1. **Seed every dataset with its best-established items first.** Criteria: settled anatomy,
   measured in humans, published quantitative data, ideally a model. Expand outward from there.
   - reflexes: stretch (knee jerk), vestibulo-ocular, blink, pupillary light, baroreflex;
   - connectome: the strongest, most replicated connections (the 99th-percentile variant);
   - nerves: major named nerves with measured conduction velocities;
   - tracts (if real ones arrive): classic bundles (corticospinal, arcuate, optic radiation);
   - circuits: baroreflex first.
2. **Reflexes: a generous index, rigorous loops.**
   - In the index if a major source classifies it as a reflex (GO, MeSH, a textbook); the
     source is shown. Names, summaries and links come from the existing match pipeline.
   - Tagged along the established axes: synapses (mono/poly), centre (spinal, brainstem,
     long-loop), effector (somatic, autonomic), receptor (superficial, deep), innate vs
     conditioned, primitive vs postural.
   - Debated items are flagged as debated, with a line on why.
   - **Becomes a loop only with a writable arc:** receptor, afferent, centre, efferent and
     effector named, each with a source and grade, pointing at structure keys.
3. **Quantities carry absolute units, ranges and sources:** latencies, time constants,
   conduction velocities, gains. SI units are a shared reference like structure keys and MNI
   space (ADR 0008): anything in the same units can be compared or combined. Circuit steps get
   numeric timing (value or range, unit, source) next to the existing `speed` category.
4. **Cross-dataset results are computed, labelled and compared, never asserted.** Example: nerve
   path length (Z-Anatomy geometry) ÷ measured conduction velocity = a predicted latency, shown
   next to the measured reflex latency, labelled as a prediction.
5. **Time is one axis.** All loops can sit on one logarithmic timescale (ms reflexes → s
   baroreflex → min thermoregulation → h hormones), and Dynamics playback (ADR 0007) scales time
   to match: slow motion for milliseconds, time-lapse for hours.

Rejected options:
- **Pick one definition of "reflex" as truth.** Hides real disagreement; the claims ladder wants
  it shown.
- **Import everything a source calls a reflex as a loop.** Most items have no arc data; loops
  would be guesses.
- **Categories only (ms/s/min/h).** Can't be compared, combined or checked against predictions.

## Consequences

- Easier: early content that is hard to dispute; comparisons across datasets; a timescale
  ladder as a view in its own right; grades mostly high at the start, which builds trust.
- Harder: every number needs a source; arcs are hand-written; the circuit schema grows numeric
  timing.
- Builds on: ADR 0003 (structure keys), 0007 (Dynamics layer), 0008 (shared references); VISION
  claims ladder.
- Open: which textbook(s) are the default reference for arcs and timings; how ranges and
  individual variation are shown; whether reflex tags come from MeSH's tree or are hand-made.
