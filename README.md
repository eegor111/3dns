# 3DNS (Neuro-Visualizer)

## Concept
A "Google Earth for the Mind." An interactive, 3D web-based explorer for the human nervous system. 3DNS allows users to visually trace neural pathways, map somatic sensations, and explore the architecture of conscious experience.

## Tech Stack
This project is built using a modern **TypeScript MERN Stack** paradigm, heavily leaning on the client-side GPU for rendering.

*   **Frontend:** React (via Vite) + TypeScript
*   **3D Engine:** Three.js wrapped in React Three Fiber (R3F) & Drei
*   **Data & Knowledge Layer:** Node.js / Express backend with MongoDB (MERN) serving the functional graph (JSON) and wiki/article data.
*   **Asset Pipeline:** Pure JavaScript/TypeScript using `@gltf-transform` to process, compress (Draco), and manage 3D GLTF/GLB assets.

## Architecture Philosophy
While the UI is a highly visual 3D canvas, the core architecture treats the nervous system as a strict JSON Graph Data Structure (Nodes = Nuclei, Edges = Pathways). The 3D engine dynamically renders this graph using conceptual Bezier curves for pathways, rather than relying on messy, rigid tractography meshes. 

*   **Progressive Disclosure:** Deep nuclei and pathways only render when the user zooms into the relevant macro-structure to ensure 60FPS performance.
*   **Decoupled Logic:** The visual engine merely acts as a "player" for the underlying JSON functional map.
