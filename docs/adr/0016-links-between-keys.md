# 0016. Links between keys

Date: 2026-11-29

Builds on ADR 0015 (anchors publish keys). Narrows ADR 0007 point 7 and VISION §2 (Layer 3 starts
with one hand-built loop): loops come from datasets, not by hand.

## Context

- Keys alone let sources attach content to one key (an article, a lesson). Nothing says how two keys
  relate: the app holds "text about reading" and "text about the angular gyrus", never "the angular
  gyrus is involved in reading".
- Some datasets already give relations, each in a private shape shown only in its own card:
  ENIGMA (region connects to region, weight), Yeo (network contains region, share).
- More such datasets exist (SCKAN, Neurosynth, NeuroQuery, BrainMap, OBO ontologies; see the vault's
  dataset map). Their relations could be compared and combined if they shared one shape.
- A tree's "under" is not one relation. TNA lists the locus coeruleus under the fourth ventricle as a
  floor landmark; it is not part of it. Code that walks up the tree (mesh fallback) lights the
  ventricle.
- Datasets give measurements (weights, study counts, z values). Almost none give an evidence grade.
- Wanted: a learner can see what links two things, who says so, how strongly, and where nothing does.

## Decision

1. **A bundle may publish one links file:** `key · relation · key`, plus source (record or sentence it
   came from). Optional, next to the key file (0015). Format in the SSSOM spirit (tabular, one row per
   link); exact shape decided with the first two bundles that write and read it.
2. **Relations are keys.** A shared list in core, like units (0014), using OBO Relation Ontology IDs
   (part of, located in, connected to, …). A bundle that needs a relation RO lacks adds it under its own
   prefix, with a passport to the nearest RO relation ("narrower than connected to").
3. **Measurements sit on the link as the source gives them:** value, unit, how many studies or
   subjects. Never rescaled into a score. Numbers are details on a link, not separate relations.
4. **Grades are separate from measurements.** A link without a grade from an established framework
   (VISION §5) is shown as **ungraded**.
5. **Definitions and findings are labelled apart.** Ontology links (what something is, how it is
   classified) show as definitions; measured links show as findings.
6. **Tree placement without a named relation is stored as "under (unspecified)".** Roll-ups (carrying
   a fact or a mesh from part to whole) follow only real "part of" links.
7. **Loops are not hand-built.** A loop is a cycle in directed links that datasets provide.
8. **Processing is a capability.** Paths, filters, question answering (embedding model → keys → links),
   graph views and gap finding read the shared links and know nothing about any one dataset (0013).

Rejected options:
- **Each dataset keeps its own relation shape** (today). Links can't meet, and every view is bespoke.
- **One hand-built loop as the start of Layer 3.** Fragile, and limits loops to what someone types.
- **Free-text relation names.** Two sources saying the same thing would never match.

## Consequences

- Easier: one Inspector section per relation across sources; reverse lookup (concept → structures);
  paths across datasets; agreement and single-source claims visible; any link inspectable and
  flaggable on its own.
- Harder: every bundle with relations maps them onto RO; feeders and the runner handle links files;
  the combined index (0015) grows.
- To do: ENIGMA and Yeo publish their relations as links files; FIPAT's trees become "under
  (unspecified)" links; mesh fallback walks only "part of".
- Open: the links file's exact columns; how a link shows its strength visually without implying a
  grade; which grading framework (VISION §5).
