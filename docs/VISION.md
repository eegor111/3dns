# 3DNS Vision & Epistemic Principles

Why 3DNS exists, what it is and isn't, and how it handles evidence and uncertainty.
How it's built: `ARCHITECTURE.md`. Dataset contract: `BUNDLES.md`. Decisions: `adr/`.
Written from conversations with the maintainer; evolves with the project. Checked 2026-11-30.

## North Star

Above everything else in this file. Written by the maintainer, 2026-11-11.

**Who this is for:** struggling, curious young people. Self-taught learners with no money, no tutor, and no one to ask. Every other user comes second to them.

**The decision rule:** for every choice, ask *"Does this make the knowledge more or less accessible to them?"* If it makes it less accessible, we don't do it.

**Why:** the internet and free software took me in when I had nothing and no one. This project exists to pay that forward. I believe education is the only real solution to the world's problems: slow, unglamorous, and the only thing that compounds.

**Priorities, in order:**
1. **Free and open, forever.** No paywalls, no ads, no accounts required to learn.
2. **Runs on cheap hardware.** The people this is for mostly have old, budget laptops, not good ones.
3. **Honest about certainty.** Every claim points to a public source and shows how strong the evidence is. Uncertainty is shown, never hidden.
4. **Show what exists.** Linking to many different resources (datasets, textbooks, atlases, ontologies, wikis, models, papers) — and crediting the people behind them with **Monuments** — is a core feature, not a side effect. Many learners never find out these public treasures exist; part of the mission is making them visible and reachable from one place.

**For AI assistants and contributors:** when in doubt, choose the option that a self-taught learner on a slow connection and an old, cheap laptop would thank you for.

## 1. Mission

Accessibility of real, empirical knowledge about the nervous system and how the body regulates itself.
- Explaining supported mechanisms and structure in context, with minimum friction: **primary**.
- Exposing unsupported claims and gaps in knowledge: **secondary**, falling naturally out of the same structure.
- Educational tool for thought — **a curious learner and a domain expert using the same honest instrument**. Not clinical, not therapy, not diagnosis.
- Canonical reference anatomy, not one person's scan ("an explorable model of the body", not a clinical digital twin).
- Every piece of text and data carries its source, licence, and reproducible build script (`BUNDLES.md`). Personal notes stay visibly separate from sourced content.
- Organizes and superimposes existing public evidence; makes no new scientific claims.

## 2. Layers

| Layer | Gives | Claim type |
| :--- | :--- | :--- |
| **1. Atlas & Terminology** | 3D anatomy (`zanatomy`), official nomenclature (`fipat`), ontology hierarchies (`0017`) | what exists, what it's called, where it sits |
| **2. Contextual Knowledge** | per-key summaries, textbooks, IDs, regional networks (`wikipedia`, `wikidata`, `openstax`, `enigma`, `yeo`) | what is written or measured about it |
| **3. Statements & Control Loops** | attributed 1-hop `statements` (`0016`, `0018`), circuits, and published physiological models (`0013`) | how parts act on each other over time, and how sure we are |

Layers 1 + 2 are live today across seven independent bundles. Layer 3 grows from dataset `statements` and published models (never hand-invented wiring).

## 3. Openness & Dual-Component Sharing (ADR 0004, 0006, 0019)

- **No single owner of truth.** Goal: professors, researchers, clinicians, students, and curious outsiders use the same meeting place; experts' corrections and bundles improve the commons.
- **MIT Infrastructure + Per-Bundle Data Licences:** Core shell, capabilities, and pipeline scripts are **MIT-licensed** so any institution or builder can adopt the architecture freely. Each dataset bundle (`bundles/<name>/`) keeps its parent source's licence (`CC0`, `CC BY-SA`, `CC BY-NC-SA`, `CC BY-ND`, `BSD-3`, etc.), meeting only at display time through shared keys.
- **Machines do bulk work; machines cross-check machines; humans review flags.** Datasets are fetched and matched by deterministic scripts (and cross-checked where AI assists), with every override carrying a written reason and every field flaggable (`flagRegistry`, ADR 0010).

## 4. Two Abstraction Ladders

3DNS navigates along **two perpendicular ladders** so learners never lose context when zooming in:

### 4.1 Body & Concept Scale
```
Subjective report       "tight chest", "dizzy standing up"
Construct / Task        reading, walking, threat appraisal, interoception
Bodily pattern          heart rate, blood pressure, breathing, muscle tone, gut
Systems                 autonomic, HPA axis, circadian timing, neuromodulatory tone
Circuits / Loops        reflex arcs, pathways, negative/positive feedback cycles
Structures              organs, vessels, nerves, gyri, brainstem & hypothalamic nuclei
Molecular               transmitters, hormones, receptors, ion channels, genes
```

- **1-hop sourced statements only (ADR 0018):** each arrow between or within levels is a single sourced statement (`subject · predicate · object` + qualifiers). Multi-hop paths are explored live on top with compounding uncertainty, never baked in as inferred facts.
- **Honest gradient from bottom to top:** lower rungs (reflexes, autonomic/endocrine loops) form tight, signed causal loops; higher rungs (tasks like *reading*, emotion theories, felt experience) visibly shift into statistical associations (avoiding the reverse-inference trap, Poldrack 2006) and labelled competing models.

### 4.2 Time & Law Scale (Bret Victor's Ladder)
- **Moment (`t = now`):** live state on the 3D body (pulsing vessels, active nerves).
- **Trace (over time):** unrolled timeline curve you can see at a glance and scrub.
- **What-if (over parameters):** trigger a disturbance (`Stand up`) or move a parameter and watch the trace respond.
- **Transfer law (compressed subloop):** collapse a fast inner reflex into its steady-state input→output curve (e.g. baroreflex S-curve) so millisecond reflexes and 24-hour hormone rhythms can coexist on weak hardware without losing clarity.

## 5. Evidence, Measurements & Grades (ADR 0016, 0018)

1. **Transparency over coverage.** Gaps where no public source speaks stay visibly blank — gaps are findings too.
2. **Definitions vs. Associations vs. Causal Findings (`knowledge_level`).** Ontological definitions (*"masseter is innervated by mandibular nerve"*) are shown apart from statistical correlations (fMRI co-activation) and mechanistic/interventional findings.
3. **Raw measurements ≠ Evidence grades.** Datasets keep their native measurements (`weight`, `share`, `z`, sample size `n`), never rescaled into an invented 0–100 score.
4. **Established grading frameworks only.** Until a statement carries a grade from an established framework (candidates under evaluation: EBM+, OHAT, Hooijmans animal-GRADE, or explicit GRADE-inspired mechanistic rubric), it is shown explicitly as **`ungraded`**.
5. **Excluded as mechanism sources:** unverified somatic/practitioner metaphors (e.g. polyvagal theory as neural wiring). Metaphors and subjective `N=1` introspection notes stay strictly separated from the evidence layer.

## 6. 2D Circuit & Loop View (Direction)

- **3D = geometry (*where* it lives). 2D = topology (*how* it's wired and signed).**
- Target: a reusable 2D graph/patchbay capability showing small directed, signed (`+` / `−`) subgraphs where macro loops (`Acute Stress`) can unfold in place into meso-scale nuclei (`Carotid sinus → CN IX → NTS → CVLM → RVLM`) while synced with the 3D camera.
- Whole-brain dense matrices belong in adjacency/ranked views rather than hairball node-link diagrams (Ghoniem et al. 2004).

## 7. Open Scientific & Product Questions

1. **Grading rubric selection:** evaluate EBM+ (Parkkinen et al. 2018) and OHAT for mechanistic/animal-to-human physiology chains.
2. **Meso-scale brainstem & hypothalamic nuclei:** Z-Anatomy and 82-region ENIGMA lack small loop integrators (`NTS`, `RVLM`, `LC`, `VTA`, `PAG`, `SCN`, `PVN`); evaluate `CIT168` (`CC BY 4.0`) and `Brainstem Navigator` (check NITRC licence) aligned via shared anatomical landmarks.
3. **HCP data terms on derived group averages:** confirm with Human Connectome Project whether shipping the 82-region group-averaged ENIGMA matrix in a free educational viewer requires end-user terms click-through (`bundles/enigma/DATASET.md`).
4. **Visual encoding of confidence & disagreement:** show multi-source agreement, single-source claims, and ontology parent disagreements clearly without relying on colour alone (`Design Standards`, WCAG AA).
