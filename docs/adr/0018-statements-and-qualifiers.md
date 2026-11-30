# 0018. Statements and qualifiers

Date: 2026-11-30

Refines ADR 0016 (links between keys): renames the links file to **statements**, separates verbs
(`relations`) from sentences (`statements`), adds physiological qualifiers, and forbids baked
multi-hop inferences.

## Context

- `links` already means three other things in the codebase: bilateral 3D mesh pairing
  (`entityLinks.ts`), textbook word mentions (`openstax/links.json`), and Wikipedia article lookups
  (`wikipedia/links.json`). Using `links` for `key · relation · key` collides with all three.
- Bare triples (`A · relation · B`) contradict themselves in physiology when context is missing:
  noradrenaline dilates skeletal-muscle vessels via beta-2 receptors and constricts gut vessels via
  alpha-1 receptors. Wiring (`nerve supplies organ`) only becomes a playable feedback loop when
  sign (`+` / `−`), carrier/receptor, and timescale are attached.
- Chaining assertions across datasets (`A connects to B` + `B co-activates with reading` → `"A is
  involved in reading"`) connects everything within a few hops and amplifies reverse-inference traps
  (Poldrack 2006).
- Established open-science models already solve these parts: **Wikibase** (attributed statements +
  qualifiers + references), **Biolink Model / KGX** (flat CURIE TSVs with qualifier and
  `knowledge_level` columns, from the same OBO/Monarch ecosystem as UBERON and SSSOM), and
  **BEL / GO-CAM** (signed causal steps anchored to anatomy).

## Decision

1. **Name: `statements` (`statements.tsv` / `statements.json`).**
   - **`keys`** = nouns (anchors, ADR 0015).
   - **`relations`** = Core's shared vocabulary of verbs (OBO Relation Ontology IDs, ADR 0016).
   - **`crosswalk`** = same-noun ID translation across sources (`*.sssom.tsv`, ADR 0015 / 0017).
   - **`statements`** = attributed sentences (`subject · predicate · object` + qualifiers + source)
     published by a bundle.
2. **Wikibase semantics in KGX / SSSOM tabular form.** A statement records what a specific source
   asserts, never "merged truth". Multiple sources stating different parents or effects on the same
   key coexist side by side with their source badges.
3. **Optional qualifiers carry physiological context.** Alongside raw measurements (`value`, `unit`,
   `n`; ADR 0016 point 3), statements may carry structured qualifiers when the source provides them:
   - `knowledge_level`: definition (ontology) vs statistical association vs causal finding.
   - `direction` (`+` / `−`, increases / decreases) and `aspect` (activity, concentration, tone).
   - `via` (receptor, nerve, hormone, tract), `context` (anatomical location or condition), and
     `timescale` (ms / s / min / h).
   Adopt only columns the app renders; ignore domain bloat from upstream specs.
4. **1-hop sourced statements only.** Bundles never bake multi-hop transitive inferences into
   `statements`. Path-finding and loop discovery run live on top, require compatible verbs, and
   visibly compound uncertainty at every hop.
5. **Honest abstraction gradient.** Lower rungs (reflexes, autonomic/endocrine control) can form
   signed closed loops; higher rungs (tasks like reading, psychological models, felt states) stay
   labelled as statistical associations or competing models where causal wiring is unknown.

## Consequences

- Easier: zero naming collision with `links`; one mental grammar (`keys` + `relations` +
  `qualifiers` = `statements`); seamless path from ontology trees (0017) to two-way Inspector cards
  to signed 2D feedback loops (BEL / GO-CAM style) without changing file concepts.
- Harder: path and loop tools must enforce verb-compatibility rules and hop-decay rather than
  treating every statement as a uniform graph edge.
- Open: exact column header names of `statements.tsv`, settled when the first two bundles (`yeo` /
  `enigma` and `fma` / `uberon`) write and read it.
