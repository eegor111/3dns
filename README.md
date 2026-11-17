# 3DNS (Neuro-Visualizer)

An open-source, interactive 3D explorer for the human nervous system and body.

## Mission & Vision

3DNS makes empirical knowledge about the nervous system accessible, structured, and visual.

* **Brain & Body as One System:** Explore the canonical reference nervous system at the mesoscale alongside muscles and internal organs. Click anything: a short summary, a link to read more, your own notes.
* **Every Text Carries Its Source:** Summaries come from Wikipedia, attributed (CC BY-SA). Personal notes stay visibly separate from sourced content.
* **Accessible & Free Public Good:** Built to run smoothly in the browser (20+ FPS even on modest student laptops via progressive chunking and `EXT_meshopt_compression`), with optional full-fidelity models for desktop hardware.
* **Decoupled Data & UI:** The UI shell (React + Three.js / R3F + Zustand microkernel) is strictly separated from the underlying datasets (self-describing JSON graphs and glTF/GLB assets), so either can be reused, audited, or extended independently.
* **Next:** functional control loops across brain and body, every step graded on its empirical support.

> *3DNS is an educational and exploratory resource. It makes no new scientific claims and is not a clinical, diagnostic, or therapeutic tool.*

## Documentation

> These docs are written by AI, from conversations with the maintainer, and change as the project and his understanding grow. Nothing here is set in stone. Corrections welcome.

* [**Vision & Epistemic Principles**](docs/VISION.md) — Why 3DNS exists, the abstraction ladder, and how evidence is graded.
* [**Architecture**](docs/ARCHITECTURE.md) — One-page map of the microkernel UI shell, blackboard state, and extensions.
* [**Data Pipeline**](docs/PIPELINE.md) — How anatomical meshes and connectome datasets are compiled and optimized offline.
* [**Architecture Decision Records (ADRs)**](docs/adr/README.md) — Key structural decisions and contracts.
