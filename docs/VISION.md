# 3DNS Vision & Epistemic Principles

Why 3DNS exists, what it is and isn't, how it handles evidence.
How it's built: `ARCHITECTURE.md`. Decisions: `adr/`.
Written by AI from conversations with the maintainer. Evolves with the project; not set in stone.

## North Star

Above everything else in this file. Written by the maintainer, 2026-11-11.

**Who this is for:** struggling, curious young people. Self-taught learners with no money, no tutor, and no one to ask. Every other user comes second to them.

**The decision rule:** for every choice, ask "Does this make the knowledge more or less accessible to them?" If it makes it less accessible, we don't do it.

**Why:** the internet and free software took me in when I had nothing and no one. This project exists to pay that forward. I believe education is the only real solution to the world's problems: slow, unglamorous, and the only thing that compounds.

**Priorities, in order:**
1. **Free and open, forever.** No paywalls, no accounts required to learn.
2. **Runs on cheap hardware.** The people this is for mostly have old, budget laptops, not good ones.
3. **Honest about certainty.** Every claim points to a public source and shows how strong the evidence is. Uncertainty is shown, never hidden.
4. **Show what exists.** Linking to many different resources (datasets, textbooks, atlases, wikis, papers) is a core feature, not a side effect. Many people never find out these resources exist; part of the mission is making them visible and reachable from one place.

**For AI assistants and contributors:** when in doubt, choose the option that a self-taught learner on a slow connection and an old, cheap laptop would thank you for.

## 1. Mission

Accessibility of real, empirical knowledge about the nervous system.
- Explaining supported claims, structured, minimum friction: **primary**.
- Exposing unsupported claims: secondary, falls out of the same structure.
- Educational tool. Not clinical, not therapy, not diagnosis.
- Canonical reference anatomy, not one person's brain.
- Every piece of text carries its source, with a link to the full original. Personal notes stay visibly separate from sourced content.
- Organizes existing evidence. Makes no new scientific claims.

## 2. Layers

| Layer | Gives | Claim type |
| :--- | :--- | :--- |
| 1. Atlas | 3D anatomy, full classification tree, runs on student laptops | what is where |
| 2. Knowledge | per node: short summary (from Wikipedia), sources, personal notes | what it does, what we know |
| 3. Claims ladder | circuits, loops, activation patterns, each step graded | how it fits together, how sure |

Layers 1+2 = dependable core. Layer 3 builds on it, starting with one loop (baroreflex).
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

Applies to Layer 3. Plain transparent language with sources is acceptable; it isn't an invented score.

Decided:
1. Transparency over coverage.
2. Established grading frameworks, not invented scores.
3. Framework runs out of grades → mark **ungraded**, explicitly.
4. Polyvagal theory excluded as mechanism source.

Open: which framework.
- GRADE (high / moderate / low / very low) rates a body of evidence for clinical outcomes, via systematic review.
  Using its labels per mechanistic step without its process overclaims. If used: "GRADE-inspired" + written rubric.
- Check first (not yet verified): EBM+ (Parkkinen et al. 2018, mechanisms in medicine),
  OHAT (US NTP; human + animal + mechanistic evidence), Hooijmans et al. 2018 (GRADE for animal studies).
- Serial chain: weakest step limits it. Parallel paths (e.g. vagal + sympathetic arms): the loop can be
  better established than its weakest single step.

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

- Before Layer 3 ships: grade its content per §5.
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
6. Notes storage: export/import JSON, direct file write (Chrome/Edge), or desktop app.
7. Summary order: which nodes first. By hand, organ by organ.
8. Friction log: one line per snag while learning in the app (wanted X, did Y, hard because Z). Where: vault?
9. Connectome grain: today 82 regions (ENIGMA) + tract curves, no nuclei. The curves are drawn by rules (`parse_hcp.py`), not traced from the HCP842 atlas; their metadata still says HCP842. Nucleus-level needs other data; human data at that grain is sparse.

## 10. Directions

Exploratory thinking: vault `3dNeuroCybernetics Vision (draft).md`.

- **Next: control loops as the identity** (the grant ask). First loop: baroreflex (vault `Baroreflex (draft).md`). Atlas = stage, loops = play, evidence ladder = honesty.
  Headline macro loop: stress response (baroreflex → sympathetic arm → breathing → HPA axis).
- **Meso-scale map.** Nucleus-to-nucleus graph across loops, keyed by shared anatomy IDs.
  Open question it lets people test, not a claim it makes: how far does architecture alone
  explain how layers of perception are built?
- **Subjective layer.** Reports from practitioners (therapists, athletes) shown alongside evidence,
  never mixed with it. Measured / reported / interpreted kept visibly separate.
  Starts as introspection mode (maintainer, N=1, labelled).
- **Loop playback.** Run loops in real time with published quantitative models; fast subloops collapsed into one equation. Vault `Science/Quantitative Loop Models (parked).md`.
- **Mental control loops.** Exploratory, published as conjecture, never fact. Precedent: Perceptual Control Theory (Powers 1973).
- **Biofeedback training.** Education and training, not therapy. Needs hardware.
- **Community curation.** Domain experts review and grade; shown per item (`reviewed_by`).

### Idea pins (parked until graded claims + per-item sources exist)

- **Nerve neurochemistry.** Transmitter, receptor and effector per nerve. Today `get_neurochemistry`
  (`.zanatomy_import/modules/neuro_modalities.py`) fills it from category templates, so all mixed nerves
  share one text and one citation. Ignore; rebuild per nerve with sources, or drop.
- **Neuromodulation systems.** `neuromodulation_systems.json`, 4 systems, origin unverified (§8). Ignore for now.
