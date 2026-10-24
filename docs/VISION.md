# 3DNS Vision & Epistemic Principles

Why 3DNS exists, what it is and isn't, how it handles evidence.
How it's built: `ARCHITECTURE.md`. Decisions: `adr/`.

## 0. v1 anchor

Changes rarely, and only by deliberate decision. Everything else here and in the vault may evolve.
Last set: 2026-10-23.

- **v1 is:** a proof of concept. The 3D atlas plus one control loop running on it: the baroreflex.
  Click any step: what it does, how sure we are, sources.
- **v1 isn't:** public subjective contributions, community grading, biofeedback, claims about perception.
  Those are directions (§10), not promises.
- **Content rule:** least questionable data only. Every claim traces to a standard textbook or review.
  Animal-only evidence is labelled. Anything beyond that: not in v1.
- **Grading:** maintainer assigns, provisionally (§9 Q1). Every grade challengeable.
- **Contribution:** "Challenge this step" = link to a prefilled GitHub issue. No in-app system.
- **Gates.** Go further only if both pass:
  1. **Makes sense:** a physiology teacher and a somatic practitioner each follow the baroreflex loop
     without explanation. Watch, don't explain.
  2. **Runs on an average PC:** 20+ FPS with the loop active on the reference laptop
     (HP EliteBook 840 G8, 11th-gen i5, 32 GB RAM, integrated graphics).

## 1. Mission

Accessibility of real, empirical knowledge about the nervous system.
- Explaining supported claims, structured, minimum friction: **primary**.
- Exposing unsupported claims: secondary, falls out of the same structure.
- Educational tool. Not clinical, not therapy, not diagnosis.
- Canonical reference anatomy, not one person's brain.
- Organizes existing evidence. Makes no new scientific claims.

## 2. Layers

| Layer | Gives | Claim type |
| :--- | :--- | :--- |
| 1. Atlas | 3D anatomy, full classification tree, runs on student laptops | what is where |
| 2. Knowledge | per node: short summary (from Wikipedia), sources, personal notes | what it does, what we know |
| 3. Claims ladder | circuits, loops, activation patterns, each step graded | how it fits together, how sure |

Layers 1+2 = dependable core. v1 adds one Layer 3 loop (baroreflex) as proof of concept (§0).
Further Layer 3 content = opt-in, labeled extensions.

## 3. Openness

- No single owner of truth. Goal: professors, therapists, researchers use it to explain to outsiders and each other; their credibility and corrections improve content.
- Hosted free version online. Full models downloadable for better hardware.
- Anyone writes and plugs in extensions. Hence: heavy standardization + docs.
- Data and UI independent. Data = self-describing files keyed by canonical IDs. Reuse either without the other.

## 4. Abstraction ladder

```
Subjective report       "tight chest", "feel small"
Construct               anxiety, threat appraisal, interoception
Bodily pattern          muscle tension, HR, breathing, gut
Systems                 autonomic, HPA, neuromodulatory tone
Circuits                pathways, loops
Structures              nuclei, gyri, nerves, organs   ← layer 1
Molecular               transmitters, receptors, hormones
```

- Each line between levels = one inference, own evidence.
- **Down** (how is it built): from structure/input, up to where evidence stops.
- **Up** (what could cause it): many candidate paths with grades. Never one answer (reverse inference, Poldrack 2006).
- **Stress test:** split claim into steps; show the step with nothing under it.
- Top rung encoding candidate: body location (Nummenmaa et al. 2014 bodily maps) + valence/arousal (Russell circumplex). Dimensions link to physiology better than emotion labels (Siegel et al. 2018).

## 5. Evidence model

Decided:
1. Transparency over coverage.
2. Established grading frameworks, not invented scores. Base: GRADE (high / moderate / low / very low). Adapted for mechanistic claims; say so.
3. Framework runs out of grades → mark **ungraded**, explicitly.
4. Polyvagal theory excluded as mechanism source.

Proposed:
5. Separate uncertainty types per step: **connection** (is link real), **association** (is relationship real), **construct** (is concept coherent).
6. Chain no stronger than its steps. Show compounding.
7. Named levels + citation + one-line justification. No decimals.
8. No source → hypothesis.
9. Visual metaphors labeled as metaphors.

Step shape (illustrative):

```json
{
  "id": "step.lc_to_cortex_gain",
  "from": "nervous.brainstem.locus_coeruleus",
  "to": "nervous.cortex",
  "statement": "Locus coeruleus activity raises cortical sensory gain.",
  "connection": { "grade": "high", "basis": "anatomical tracing" },
  "association": { "grade": "moderate", "basis": "..." },
  "construct": null,
  "sources": ["..."],
  "justification": "...",
  "reviewed_by": []
}
```

## 6. 2D circuit view (direction)

- 2D = topology (what connects, which direction). 3D = geometry (where). Textbook circuit diagrams are 2D for this reason.
- Current 2D view: generic layouts (axial flatten, concentric, circle, force) + undirected edges. Can't show loops. Prune later.
- Target: small subgraphs (one circuit), **directed + signed** edges, layout with meaning (input → output, or rows = ladder levels), feedback edges drawn back.
- Whole-brain overview: adjacency matrix beats node-link for dense graphs (Ghoniem et al. 2004).
- Needs new data (directed, signed, sourced circuits), not just new layout.

## 7. Process

- Before release: grade existing content per §5.
- After release: public criticism expected. Sort for constructive, harden.
- Long-term: domain experts review; shown per item (`reviewed_by`).
- Each graded step challengeable individually.

## 8. Audit: Neuromodulation spec (2026-10-15)

Removed: polyvagal "social engagement" label, unsourced `tuning_rules`, somatic state engine section, "emotional valence" + "mood stability" claims, wrong parasympathetic respiratory effect.

Open:
- `system_noradrenaline.somatic_state` mixes central LC with peripheral sympathetic / adrenal effects. Split into two systems.
- Structural data: likely textbook-grade. Needs grades + references.
- `public/data/connectome/*.json` may still hold removed fields.

## 9. Open questions

1. Who assigns grades: maintainer, data sources, LLM pass + human review, community, mix.
2. Data sources for stress tests: Cognitive Atlas, Neurosynth / NiMARE. Status + licenses unchecked.
3. Licensing: Wikipedia text CC BY-SA (attribution, share-alike). Z-Anatomy: CC BY-SA 4.0, some parts non-commercial (details: vault, Science Standards §4.1).
4. Visual channel for confidence; must not collide with the Visual Encoding Spec (vault).
5. Claim extensions × canvas scoping (vault, Extension API §9).

## 10. Directions (not v1)

Only pursued if the §0 gates pass. Exploratory thinking: vault `3dNeuroCybernetics Vision (draft).md`.

- **Control loops as the identity.** Atlas = stage, loops = play, evidence ladder = honesty.
  Headline macro loop: stress response (baroreflex → sympathetic arm → breathing → HPA axis).
- **Meso-scale map.** Nucleus-to-nucleus graph across loops, keyed by shared anatomy IDs.
  Open question it lets people test, not a claim it makes: how far does architecture alone
  explain how layers of perception are built?
- **Subjective layer.** Reports from practitioners (therapists, athletes) shown alongside evidence,
  never mixed with it. Measured / reported / interpreted kept visibly separate.
  Starts as introspection mode (maintainer, N=1, labelled).
- **Biofeedback training.** Education and training, not therapy. Needs hardware; latest stage.
- **Community curation.** Domain experts review and grade; shown per item (`reviewed_by`).
