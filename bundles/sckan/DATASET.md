# SCKAN autonomic and sensory neuron populations

STEP_ORDER: fetch, build

<!--
This file describes the source as it is. What we did with it lives in METHODS.md.
The Docs page shows each `## ` section below as one tab: Technical, Scientific, UI/UX.
Counts that a script can produce belong in reports/, not here.
-->

## Monument

Anatomists and neuroscientists in NIH's SPARC programme read decades of tracing studies, textbooks and
their own experiments, and wrote down, one group of nerve cells at a time, where each group starts,
which nerves and ganglia it runs through, and which organ it reaches. The result is an open,
machine-readable map of how the brain and spinal cord talk to the heart, gut, bladder and the rest of
the body, with the papers behind every route.

- **Built from:** expert-curated neuron populations from SPARC research, literature and textbooks, encoded as ApiNATOMY models and Neuron Phenotype Ontology (NPO) definitions
- **People:** the SPARC Anatomy Working Group (SAWG) and SPARC Knowledge Core (K-CORE); FAIR Data Informatics Lab at UC San Diego (SciCrunch); Bernard de Bono's ApiNATOMY team; expert curators credited per population
- **Years:** SPARC since 2017; SCKAN releases since 2021, quarterly
- **Scale:** several hundred neuron populations across organs and species, each with start, route and endpoints
- **Links:** [SCKAN overview (Frontiers 2025)](https://doi.org/10.3389/fninf.2025.1541184) · [Accessing SCKAN](https://docs.sparc.science/docs/accessing-the-sparc-connectivity-knowledge-base-of-the-autonomic-nervous-system-sckan) · [NIF-Ontology releases](https://github.com/SciCrunch/NIF-Ontology/releases) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

## Technical

### Format

- **Releases:** git tags `sckan-YYYY-MM-DD` of `SciCrunch/NIF-Ontology`, each with release assets: a
  ~151 MB zip of plain Turtle (RDF) files plus a graph-database journal, a SciGraph zip and a Docker
  image. Older releases are archived on Zenodo.
- **Populations** are OWL classes (Neuron Phenotype Ontology). A class is defined as the intersection
  of facts: `hasSomaLocatedIn`, `hasAxonLocatedIn`, `hasAxonPresynapticElementIn`,
  `hasDendriteLocatedIn`, sensory endings, `hasForwardConnectionPhenotype` (synapses onto another
  population), and phenotypes (sympathetic / parasympathetic, pre / post-ganglionic, sex). Species
  and circuit role sit on `rdfs:subClassOf`.
- **Route order:** `neuronPartialOrder`, a nested list (tree) of places from cell body outwards.
- **Papers:** `literatureCitation` (DOIs, ISBNs) and a free-text `reference` per population.
- **Places** use UBERON IDs or InterLex `ILX:` terms (SPARC's own finer places: chain ganglia, rami,
  small plexuses). ILX labels and their links to UBERON are in `sparc-community-terms.ttl` and
  `npo-merged.ttl`.
- **Same file, other catalogues:** `npo-merged.ttl` also holds neuron types that are not SCKAN
  (Allen cell types, Markram 2015, Huang 2017, …). They are told apart by the class each definition
  starts from (`NeuronSparcNlp`, `NeuronApinatSimple`, `NeuronApinatComplex`, `NeuronComposer`).

### Coverage

- Autonomic (sympathetic, parasympathetic, enteric) and sensory (dorsal root, vagal afferent)
  populations, from brainstem and spinal cord to organs; some spinal and pain circuits.
- Several species: human, rat, mouse, cat, pig, dog and others. Some populations carry no species.
- Not covered: brain-internal circuits, cortex, most somatic motor wiring.

### Version

Release tag `sckan-2026-11-11`, asset `release-2026-11-11T213439Z-sckan.zip`, pinned with SHA-256
fingerprints in `scripts/fetch.py`.

### Licences

- **Code (scripts):** same as the 3DNS repository (MIT).
- **SCKAN / NIF-Ontology:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (`sources/LICENSE-NIF-Ontology`).
- **InterLex terms:** SciCrunch Terms of Use: content under a Creative Commons Attribution licence
  (version not stated); cite SciCrunch and the original source.
- **UBERON IDs:** CC BY 3.0 (see the `uberon` bundle).
- Credit line: *Connectivity from SCKAN (NIH SPARC), CC BY 4.0; terms from InterLex (SciCrunch) and UBERON.*

### Requires

- None to build. Places are resolved at runtime through Core's crosswalk; best with the `uberon`
  bundle built. The build report reads `public/data/crosswalk/` and the Z-Anatomy node map if present.

## Scientific

### What it covers

- Each population is an expert's statement of where a group of neurons starts, runs and ends, with
  supporting papers. Populations are deliberately coarse: SCKAN does not say whether a population
  reaching several targets does so through branching axons or separate subgroups.
- Knowledge level: curated assertions from literature and expert input, not measurements.

### Quirks and errors found

- Many places are InterLex terms that are narrower than any UBERON term (a specific segment of the
  sympathetic chain); some have no link to UBERON at all.
- Some populations have several starting places at once (blank root in the route tree).
- Phenotypes are sometimes written as negations ("not X") in other catalogues of the same file; none
  occur in SCKAN's own sets in this release.

### Open questions

- Should rat-only populations be shown, and how clearly labelled, in a human-body app?
- Which populations are SCKAN's "simple" connectivity vs detailed ApiNATOMY models, for display?

## UI/UX

### What the source offers its users

- **SPARC connectivity maps** (sparc.science/apps/maps): flatmaps of organs and nerves; click a
  population to see its path.
- **SCKANNER** and **SCKAN Explorer**: search by origin, target or via; tables exportable as CSV / PDF.
- **SCKAN NLI**: questions in plain language.
- SPARQL / Cypher queries against the graph database (Docker).
