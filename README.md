# 3DNS (Neuro-Visualizer)

An open-source, interactive 3D explorer for the human nervous system and body.

## Mission & Vision

3DNS makes empirical knowledge about the nervous system accessible, structured, and visual—bridging spatial anatomy with functional control loops across the brain and body.

* **Brain & Body as One System:** Visualizes the canonical reference nervous system at the mesoscale alongside muscles and internal organs, mapping how circuits, neuromodulatory tone, and bodily states interact.
* **Epistemic Transparency:** Organizes existing scientific evidence across an abstraction ladder—from anatomical structures up to circuits, systemic patterns, and subjective reports—so every step in a claim can be inspected and graded on its empirical support.
* **Accessible & Free Public Good:** Built to run smoothly in the browser (+20 FPS even on modest student laptops via progressive chunking and `EXT_meshopt_compression`), with optional full-fidelity models for desktop hardware.
* **Decoupled Data & UI:** The UI shell (React + Three.js / R3F + Zustand microkernel) is strictly separated from the underlying datasets (self-describing JSON graphs and glTF/GLB assets), so either can be reused, audited, or extended independently.

> *3DNS is an educational and exploratory resource. It makes no new scientific claims and is not a clinical, diagnostic, or therapeutic tool.*

## Documentation

* [**Vision & Epistemic Principles**](docs/VISION.md) — Why 3DNS exists, the abstraction ladder, and how evidence is graded.
* [**Architecture**](docs/ARCHITECTURE.md) — One-page map of the microkernel UI shell, blackboard state, and modules.
* [**Data Pipeline**](docs/PIPELINE.md) — How anatomical meshes and connectome datasets are compiled and optimized offline.
* [**Architecture Decision Records (ADRs)**](docs/adr/README.md) — Key structural decisions and contracts.
