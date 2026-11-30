# 3DNS (Neuro-Visualizer)

An open-source, browser-based 3D explorer for the human nervous system and body — built to make empirical knowledge about how the body and brain regulate themselves accessible, navigable, and honest about certainty.

**Free forever. No paywalls, no ads, no accounts required to learn.**

## What 3DNS Is

Reading about individual brain regions, nerves, hormones, or reflexes in isolation rarely adds up to a single mental model. 3DNS puts them on **one shared stage** where you can zoom deep into one part without losing sight of the whole:

* **Brain & Body as One System:** Explore canonical reference human anatomy (`EXT_meshopt_compression` + progressive `Core` / `Detail` chunks, engineered to hold 20–60 FPS even on older budget laptops).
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

3DNS is dual-component ([ADR 0019](docs/adr/0019-mit-core-and-per-bundle-licences.md)):

* **Software (`MIT`):** Core UI shell (`src/`), capabilities, pipeline tooling (`pipeline/`), and extension/bundle scripts are licensed under the [MIT License](LICENSE) so any university, lab, educator, or toolmaker can adopt or adapt the infrastructure without friction.
* **Datasets & 3D Models (per bundle):** Each dataset bundle (`bundles/<name>/`) and its generated outputs (`public/data/`, `public/models/`) retain the licence of its parent source (`CC0-1.0`, `CC BY-SA 4.0`, `CC BY-NC-SA 4.0`, `CC BY-ND 4.0`, `BSD-3-Clause`, etc.), documented in `bundles/<name>/DATASET.md` and credited in the app's **Docs → Credits** page.
