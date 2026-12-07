# 3DNS (Neuro-Visualizer)

> **Early Prototype:** 3DNS is an early prototype, not yet shared widely nor encouraged to be shared. It is hosted live only so the maintainer can work with first collaborators.

An open-source, browser-based 3D explorer for the human nervous system and body — built to make empirical knowledge about how the body and brain regulate themselves accessible, navigable, and honest about certainty.

**Free forever. No paywalls, no ads, no accounts required to learn.**

## What 3DNS Is

Reading about individual brain regions, nerves, hormones, or reflexes in isolation rarely adds up to a single mental model. 3DNS puts them on **one shared stage** where you can zoom deep into one part without losing sight of the whole:

* **Brain & Body as One System:** Explore canonical reference human anatomy (`EXT_meshopt_compression` + progressive `Core` / `Detail` chunks, aiming for 15–20 FPS on older budget laptops).
* **Independent, Replaceable Dataset Bundles:** Every public source lives in its own isolated bundle (`bundles/<name>/`) and app extension (`extensions/datasets/<name>/`), meeting at display time through canonical anatomical keys (`TNA:<uid>`, `TA2:<id>`):
  * **FIPAT (`TA2` + `TNA`):** Official anatomical and neuroanatomical terminology, Latin/English names, synonyms, and deterministic crosswalk.
  * **Z-Anatomy:** Sculpted 3D human body meshes across seven systems, tissue palettes, and spatial bounds.
  * **Wikidata & Wikipedia:** Cross-referenced ontology IDs (`FMA`, `UBERON`, `TA98`, `TA2`) in SSSOM format and attributed article summaries.
  * **OpenStax *Anatomy & Physiology 2e*:** Full 198-section open textbook in-app, cross-linked to structures and substances.
  * **ENIGMA & Yeo 2011 / Schaefer 2018:** Normative human structural connectome (82 regions) and seven resting-state cortical networks.
* **Self-Documenting Provenance & Monuments:** Every bundle carries a **Monument** crediting the people, years, and scale behind the source, alongside an auto-generated **Methods** page (`pipeline/methods.py`) linking every transformation step and judgment call to exact lines of code on GitHub.
* **Next — Statements & Control Loops:** Attributed 1-hop `statements` (`subject · predicate · object` + physiological qualifiers, ADRs [0016](docs/adr/0016-links-between-keys.md)–[0018](docs/adr/0018-statements-and-qualifiers.md)) connecting ontology structure, nerve/vessel supply, and playable physiological feedback loops across timescales — showing both what is established and where the evidence thins out.

> *3DNS is an educational and exploratory tool for thought. It organizes existing public evidence, makes no new scientific claims, and is not a clinical, diagnostic, or therapeutic device.*

## Documentation

> Docs are written iteratively as the project grows; code and ADRs are the source of truth. Corrections and contributions welcome.

* [**Vision & Epistemic Principles**](docs/VISION.md) — North Star, the two abstraction axes, and how certainty and gaps are shown.
* [**Architecture**](docs/ARCHITECTURE.md) — One-page map of the domain-blind microkernel (`@core/*`), Zustand blackboard, capabilities, and dataset extensions.
* [**Dataset Bundles**](docs/BUNDLES.md) & [**Data Pipeline**](docs/PIPELINE.md) — How public sources are fetched, checked, built, and self-documented offline.
* [**Viewport Visibility Rules**](docs/VIEWPORT_VISIBILITY.md) — Hover isolation, selection cutaways, and ghosting behaviour.
* [**Architecture Decision Records (ADRs)**](docs/adr/README.md) — Short records of *why* key structural choices were made (`0001`–`0019`).

## Licence

**MIT covers the code only** ([ADR 0019](docs/adr/0019-mit-core-and-per-bundle-licences.md)):

* **App & Tooling Code (`MIT`):** Core UI shell (`src/`), capabilities (`extensions/capabilities/`), pipeline tooling (`pipeline/`), bundle scripts (`bundles/*/scripts/`), and extension `.ts`/`.tsx` code are licensed under the [MIT License](LICENSE).
* **Datasets & 3D Models (per extension):** Each dataset's served data lives inside its own extension folder (`extensions/datasets/<name>/data/`) next to its own `LICENSE` file and retains the licence of its upstream source. Dropping a folder from `extensions/datasets/` removes both that extension and its data from the build.

| Dataset | Upstream Source | Licence | Folder |
| --- | --- | --- | --- |
| **FIPAT (TA2 & TNA)** | FIPAT / IFAA | CC BY-ND 4.0 (terms & IDs public domain; format converted) | [`extensions/datasets/fipat/`](extensions/datasets/fipat/LICENSE) |
| **FMA v5.1.0** | Univ. of Washington SIG | CC BY 4.0 | [`extensions/datasets/fma/`](extensions/datasets/fma/LICENSE) |
| **UBERON** | OBO Foundry | CC BY 3.0 | [`extensions/datasets/uberon/`](extensions/datasets/uberon/LICENSE) |
| **SCKAN** | NIH SPARC / SciCrunch | CC BY 4.0 (+ InterLex / UBERON) | [`extensions/datasets/sckan/`](extensions/datasets/sckan/LICENSE) |
| **Z-Anatomy** | Z-Anatomy / BodyParts3D (DBCLS) | CC BY-SA 4.0 | [`extensions/datasets/zanatomy/`](extensions/datasets/zanatomy/LICENSE) |
| **OpenStax A&P 2e** | OpenStax / Rice University | CC BY-NC-SA 4.0 | [`extensions/datasets/openstax/`](extensions/datasets/openstax/LICENSE) |
| **Wikipedia** | English Wikipedia contributors | CC BY-SA 4.0 (links CC0 1.0) | [`extensions/datasets/wikipedia/`](extensions/datasets/wikipedia/LICENSE) |
| **Wikidata** | Wikimedia Foundation | CC0 1.0 | [`extensions/datasets/wikidata/`](extensions/datasets/wikidata/LICENSE) |
| **Yeo 2011 / Schaefer 2018** | CBIG / ENIGMA Toolbox | MIT / BSD 3-Clause | [`extensions/datasets/yeo/`](extensions/datasets/yeo/LICENSE) |
| **ENIGMA (prototype)** | ENIGMA Toolbox / HCP (WU-Minn) | BSD 3-Clause / HCP Open Access Data Use Terms | [`extensions/datasets/enigma/`](extensions/datasets/enigma/LICENSE) |

App matcaps (`public/matcaps/`) carry their own notice in [`public/matcaps/LICENSE.md`](public/matcaps/LICENSE.md). Core crosswalk & relation vocabularies (`public/data/crosswalk/`, `public/data/relations/`) are factual ID mappings (CC0 1.0).

**Rights holders:** If any dataset, asset, or attribution here is wrong or should not be included, please open an issue on [GitHub (`eegor111/3dns`)](https://github.com/eegor111/3dns/issues) or email `3dnervoussystem@gmail.com` and I will fix or remove it promptly.
