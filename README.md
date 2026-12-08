# 3DNS — 3D Nervous System

> **Early prototype.** 3DNS is under active development and contains known inaccuracies, gaps and rough
> edges. It is shared with a small number of collaborators for feedback and is not yet intended for wide
> distribution. Please do not rely on it for clinical, diagnostic or educational assessment purposes.

3DNS is a free, browser-based, explorable model of the human body and nervous system. It brings existing
public scientific datasets together on one 3D reference body, joined through shared identifiers, with
every piece of information traceable to its source.

**Free and open, permanently.** No paywalls, no advertising, no account required.

---

## Purpose

Knowledge about how the body is built and how it regulates itself is widely published but fragmented:
anatomy, nerve wiring, brain networks and physiology live in separate resources, each with its own
identifiers, tools and assumed expertise. 3DNS aims to:

1. **Join, not replace.** Superimpose established public datasets on a shared 3D reference body, so a
   structure can be explored across sources without losing its anatomical context.
2. **Stay honest about certainty.** Every statement carries its source. Definitions, statistical
   associations and causal findings are kept distinct, raw measurements are shown unscaled, and gaps
   where no source speaks are left visible.
3. **Remain accessible.** Run in an ordinary browser on modest hardware, so that self-taught learners,
   students, educators and domain experts can use the same instrument.

3DNS organises existing public evidence. It makes no new scientific claims and is not a clinical,
diagnostic or therapeutic tool.

## Current state

Built and running (reference hardware: HP EliteBook 840 G8, Intel Core i5, integrated graphics,
30–60 fps):

- **3D reference anatomy** from Z-Anatomy, decimated for low-end hardware and loaded on demand.
- **Official terminology** from FIPAT (Terminologia Anatomica 2 and Terminologia Neuroanatomica) as the
  shared naming layer, with Latin and English names and synonyms.
- **Anatomical ontologies:** FMA and UBERON (part-of, branch-of, tributary-of, nerve and vascular supply).
- **Peripheral and autonomic wiring:** SCKAN neuron populations (origins, routes and targets, from
  brainstem and spinal cord to organs).
- **Brain data:** ENIGMA Toolbox structural and functional connectivity (82 regions) and the Yeo 2011
  seven-network parcellation.
- **Text:** OpenStax *Anatomy & Physiology 2e* (full text, cross-linked to structures), Wikipedia
  summaries and Wikidata identifiers.
- **Cross-source identity:** a crosswalk that joins identifiers across all sources using exact matches only.
- **Statements index:** a core index of sourced, one-step statements from every dataset that publishes them.
- **Provenance pages:** for each dataset, a *Monument* page crediting its authors and a generated
  *Methods* page linking every processing step to the code that performed it.

Designed, not yet built:

- A 2D circuit view for signed (+/−) pathways and feedback loops, synchronised with the 3D view.
- Playable physiological dynamics driven by published models, bound to the same structures.
- Visible evidence grading using an established framework (statements are marked `ungraded` until then).

## Architecture

3DNS is a small core with independent, replaceable parts.

- **Core** (`src/`) holds the application shell, the shared state (a blackboard of selection, hover and
  time) and domain-neutral registries. It contains no anatomy-specific code and no 3D-engine code.
- **Modules** add capabilities such as the 3D viewport or the optional AI assistant. Each module can be
  disabled or replaced; anything that depends on it is suspended gracefully, not broken.
  *(Folder: `extensions/capabilities/`. Explorer, Inspector, Settings and Docs currently live in the core
  and are being moved to modules.)*
- **Extensions** (`extensions/datasets/<name>/`) adapt one public dataset each. Extensions never import
  one another; they meet only through shared identifiers and the core's public contracts
  (`@core/types`, `@core/store`, `@core/ui`). Module and extension boundaries are enforced by lint rules.
- **Bundles** (`bundles/<name>/`) are the offline, reproducible build for each dataset: pinned source
  downloads (SHA-256), build scripts, mapping tables, reports and documentation.

Design decisions are recorded as Architecture Decision Records in [`docs/adr/`](docs/adr/README.md).

## Standards and established practice

3DNS relies on established standards rather than inventing its own.

**Anatomy, identifiers and ontologies**
- [FIPAT](https://fipat.library.dal.ca/) *Terminologia Anatomica* 2nd ed. (TA2) and *Terminologia
  Neuroanatomica* (TNA): official anatomical terminology and identifiers.
- [Foundational Model of Anatomy (FMA)](http://si.washington.edu/projects/fma) and
  [UBERON](https://obophenotype.github.io/uberon/): anatomical ontologies.
- [OBO Relation Ontology (RO)](https://oborel.github.io/): shared definitions of relations such as
  *part of* and *innervated by*.
- [SSSOM](https://mapping-commons.github.io/sssom/): the Simple Standard for Sharing Ontological
  Mappings, used for every cross-source identifier mapping, with explicit match types.
- Prefixed identifiers (CURIEs, e.g. `UBERON:0000948`, `FMA:7088`), kept native to each source.
- [Wikidata](https://www.wikidata.org/) as a public cross-reference hub.
- [SCKAN](https://sparc.science/) (NIH SPARC) and the Neuron Phenotype Ontology, with
  [InterLex](https://scicrunch.org/scicrunch/interlex/) identifiers.

**Neuroimaging**
- Desikan–Killiany parcellation (via the [ENIGMA Toolbox](https://enigma-toolbox.readthedocs.io/)).
- Yeo et al. (2011) seven-network and Schaefer et al. (2018) parcellations.

**Knowledge representation**
- Statements follow the subject–predicate–object pattern with qualifiers and references, modelled on the
  [Wikibase](https://www.mediawiki.org/wiki/Wikibase/DataModel) statement model and the flat-file layout
  of [Biolink Model / KGX](https://biolink.github.io/biolink-model/), including Biolink's
  `knowledge_level` distinction between definitions, assertions, observations and associations.
- Only one-step, attributed statements are stored; multi-step paths are computed on demand and never
  stored as facts.

**3D and web**
- [glTF 2.0](https://www.khronos.org/gltf/) with `EXT_meshopt_compression`.
- WebGL via [Three.js](https://threejs.org/) and React Three Fiber; TypeScript, React, Vite, Zustand.
- Runs entirely client-side; no backend and no user accounts.

**Under evaluation for dynamics** (not yet in use)
- [Modelica](https://modelica.org/) / FMI and [CellML](https://www.cellml.org/) model formats, and
  published open physiology models such as Physiolibrary and the Pulse Physiology Engine.

## Documentation

Documentation is written alongside the code; where they disagree, the code is authoritative.

- [Vision and epistemic principles](docs/VISION.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Dataset bundles](docs/BUNDLES.md) and [data pipeline](docs/PIPELINE.md)
- [Viewport visibility rules](docs/VIEWPORT_VISIBILITY.md)
- [Architecture Decision Records](docs/adr/README.md)

## Running locally

Requires Node.js. The data pipeline additionally requires Python with the packages in
`pipeline/requirements.txt`.

```
npm install
npm run dev
```

## Licence

**The MIT licence covers the code only** ([ADR 0019](docs/adr/0019-mit-core-and-per-bundle-licences.md)).

- **Code (MIT):** the core (`src/`), modules (`extensions/capabilities/`), extension source code, the
  pipeline (`pipeline/`) and bundle scripts (`bundles/*/scripts/`). See [`LICENSE`](LICENSE).
- **Data and 3D models (per source):** each dataset's served files live in its own extension folder
  (`extensions/datasets/<name>/data/`) next to its own `LICENSE`, and keep the licence of the upstream
  source. Removing an extension folder removes both the extension and its data from the build.

| Dataset | Upstream source | Licence | Folder |
| --- | --- | --- | --- |
| FIPAT (TA2, TNA) | FIPAT / IFAA | CC BY-ND 4.0 (terms and IDs public domain; format converted) | [`fipat`](extensions/datasets/fipat/LICENSE) |
| FMA | University of Washington, Structural Informatics Group | CC BY 4.0 | [`fma`](extensions/datasets/fma/LICENSE) |
| UBERON | OBO Foundry / UBERON contributors | CC BY 3.0 | [`uberon`](extensions/datasets/uberon/LICENSE) |
| SCKAN | NIH SPARC / SciCrunch | CC BY 4.0 | [`sckan`](extensions/datasets/sckan/LICENSE) |
| Z-Anatomy | Z-Anatomy; BodyParts3D (DBCLS) | CC BY-SA 4.0 | [`zanatomy`](extensions/datasets/zanatomy/LICENSE) |
| OpenStax *A&P 2e* | OpenStax, Rice University | CC BY-NC-SA 4.0 | [`openstax`](extensions/datasets/openstax/LICENSE) |
| Wikipedia | English Wikipedia contributors | CC BY-SA 4.0 | [`wikipedia`](extensions/datasets/wikipedia/LICENSE) |
| Wikidata | Wikimedia Foundation | CC0 1.0 | [`wikidata`](extensions/datasets/wikidata/LICENSE) |
| Yeo 2011 / Schaefer 2018 | CBIG; ENIGMA Toolbox | MIT / BSD 3-Clause | [`yeo`](extensions/datasets/yeo/LICENSE) |
| ENIGMA (prototype) | ENIGMA Toolbox; Human Connectome Project (WU-Minn) | BSD 3-Clause; HCP Open Access Data Use Terms | [`enigma`](extensions/datasets/enigma/LICENSE) |

App matcaps (`public/matcaps/`) carry their own notice in [`public/matcaps/LICENSE.md`](public/matcaps/LICENSE.md).
The core crosswalk and relation vocabularies (`public/data/crosswalk/`, `public/data/relations/`) are
factual identifier mappings, released under CC0 1.0.

## Contact and corrections

Corrections from domain experts are very welcome. If you find an error, or if you are a rights holder and
something here is incorrect or should not be included, please open an issue on
[GitHub](https://github.com/eegor111/3dns/issues) or email **3dnervoussystem@gmail.com**, and it will be
corrected or removed promptly.
