---
trigger: always_on
---
# Project Context: 3DNS (Neuro-Visualizer)

- Treat docs in repos/vault/3dns_docs as a place for dumping clumsy undecided ideas
- Treat the repos/3dns/docs with extreme care, don't edit carelessly, but also keep in mind, i'm not a real dev, i don't know how docs are done, and none of them are set in stone, i'm just learning along the way.
- **How docs work here.** Docs are written by AI, for AI. The maintainer has limited cognitive bandwidth: keep docs terse, do the cognitive crunching in conversation.
  - **Vault** (`C:\repos\vault\3dns_docs`): external memory of past conversations. Loose ideas, drafts, session dumps. Records of thinking, not rules. Split into `design/`, `Science/`, `tech/`, plus drafts and session dumps at the root.
  - **Repo** (`docs/`): the hardened layer. Meant to grow into a self-documenting app split by science, tech and design, so future contributors (with AI) can build extensions that mesh with the existing UI/UX. Follow it, but it can still be wrong: point out problems.
  - Ideas move from vault to repo once they harden.
- **Docs are notes, not decisions.** The maintainer changes his mind often and doesn't write the docs. Status, priority and order in any doc (parked, scheduled, task lists) are stale by default. Never use them to question or redirect what he asks; his current message wins. Use docs only for facts: what's built, licences, IDs, measurements.
- Not every conversation is for building: if the maintainer is reflecting, reflect; don't push toward solutions.

## Project Vision

3DNS is an open-source, web-based, interactive 3D explorer for the human nervous system and body. An educational and exploratory tool for students, academics, and curious people: a nervous-system-centric atlas of the whole body with sourced summaries and notes, and control loops running on it. Details: `docs/VISION.md`.

## Who does the work (maintainer's intent, 2026-11-10)

- **The point of the project:** gather a community of experts, make them talk to each other and to the public. 3DNS is the meeting place.
- **The maintainer never reviews datasets or content by hand.** Never suggest it, never imply it ("you'd need to check…", "hand-review the mappings…"). He can't, and it isn't his role.
- **AI does the bulk work:** extraction, matching, summaries, filtering.
- **Machines cross-check machines:** extract twice and compare, compare against a second source, flag disagreements automatically.
- **People fix what's flagged or what they notice,** one item at a time: experts, teachers, students, the public.
- **The maintainer builds the system that makes this possible:** a source link on every field, flags, review queues, contribution paths.
- **Prefer superimposing existing datasets and open textbooks** over hand-written content. Gaps no source covers wait for experts.
- "Reviewed" / review status always means review by the community, later. Not by the maintainer.

## Core Architecture

* **Frontend / Viewer:** React + Vite.
* **3D Engine:** Three.js via React Three Fiber (R3F) & Drei.
* **Data Structure:** A JSON-based Graph structure using standard academic formats. Nodes represent biological structures, edges represent neural pathways.
* **Controller Layer:** Zustand (Global State Manager) acts as the State Machine dictating the current mode of the application.

## The Layout (Desktop-Class Web App)

The UI follows a robust, VS Code-style grid layout:

* **Left/Right Activity Bars:** Thin vertical strips for switching active extensions or opening tools.
* **Left Sidebar (Explorer):** The anatomical hierarchy tree (e.g., CNS -> Brain -> Diencephalon).
* **Right Sidebar (Inspector/Knowledge Layer):** Displays wiki articles, user notes, and theoretical data.
* **Bottom Panel (Console/Timeline):** Context-specific tools (playback timeline, simulation logs).
* **Center:** The full-bleed 3D WebGL Canvas.

## Core + Extensions Architecture (Data-Driven UI)

The application follows a strictly decoupled "Core + Extensions" pattern.

* **The Core (`src/`):** The UI Shell (VS Code grid), Core panel hosts (`Explorer`, `Inspector`, `Settings`, `Docs`), and the Zustand Blackboard (`@core/store`). Contains zero Three.js and zero biological/anatomy logic.
* **Domain-Agnostic Naming:** The Core must remain completely agnostic to the data it displays (e.g., use `Entity` or `Data` instead of `Anatomy`).
* **The Extensions (`extensions/`):** Auto-discovered capabilities (`extensions/capabilities/*`, e.g. `threejs`, `agent`) and per-source dataset extensions (`extensions/datasets/*`, e.g. `fipat`, `zanatomy`, `enigma`, `yeo`, `openstax`, `wikipedia`, `wikidata`). They import Core strictly through `@core/types`, `@core/store`, and `@core/ui`, and communicate exclusively via the Zustand Blackboard and shared keys.
* **The Dual-Lens Approach (3D vs 2D):** Separates physical anatomy (WebGL Canvas) from logical circuits (planned shared 2D Cytoscape.js graph capability).

## AI Agent Directives

Any AI agent working on this repository MUST adhere to the following rules:

### 1. Performance & Rendering (Crucial)

* **Keep it Lightweight:** The 3D scene must maintain 20+ FPS on the reference laptop (HP EliteBook 840 G8, 11th-gen i5, integrated graphics) and avoid UI thread locks.
* **Meshopt > Draco:** Do NOT use Draco compression. All assets must use `EXT_meshopt_compression` (via `gltf-transform` / `gltfpack`) to ensure instant GPU-buffer decoding without locking the CPU, which is vital for the Electron app experience.
* **Progressive Disclosure (Core vs Detail):** Rely on modular chunking instead of discrete distance-based LODs. Systems are split into `Core` and `Detail` chunks. Heavy items (like tiny lymph nodes or fascia) sit in the `Detail` chunk and are not loaded into RAM by default.
* **Model Sources Declare, Viewers Follow (UI Decoupling):** Mesh datasets (`zanatomy`) keep their own chunk rules (`core` vs `detail`) and push `files`, `inactiveIds`, `vertexColors`, and `entitySurfaces` via `registerEntitySource` (`src/store/entityRegistry.ts`). Core's Explorer and the 3D viewer never inspect dataset-specific chunk fields directly.
* **Raycasting Optimization:** The 3D Canvas must wrap geometry in a Bounding Volume Hierarchy (`<Bvh>` from `@react-three/drei`) to ensure hover/click raycasting doesn't freeze the CPU.

### 2. Data Standards & Scientific Terminology

* **Nomenclature:** Use internationally recognized scientific terminology (*Terminologia Anatomica*).
* **JSON Graph Standard:** The functional map must remain strictly separated from visual logic.

### 3. Data Pipeline & Data Quirks

* **Orchestrator Pattern:** The python data pipeline runs `main.py` outside of Blender, using `subprocess` to spin up headless Blender instances. This isolates memory, prevents crashes, and silences Blender's terminal spam to allow for a clean CLI UI.
* **Z-Anatomy Hidden Folders:** Z-Anatomy uses hidden meshes (suffix `.g` and `.j`), not Empties, as structural folders. Extraction scripts MUST parse hidden objects as `folder` types in the JSON hierarchy. Collection `2: Muscular insertions` is ignored.
* **Three.js Naming Sanitization:** `GLTFLoader` replaces spaces with underscores. Code must check `child.userData.canonicalId ?? child.userData.name` to match original JSON IDs.
* **The "One Material" Rule & Tissue Tags:** Z-Anatomy raw files contain 188 materials and zero vertex colors. The data pipeline harvests materials into `palette.source.json`, stamps a per-corner integer `_tissue_id` attribute, and pre-bakes resting natural colors into `COLOR_0`. The frontend uses a single shared `MeshMatcapMaterial` with `vertexColors: true` to drastically reduce WebGL draw calls, while enabling instantaneous CPU color mode swapping via `_tissue_id`.
* **Vertex Color Rendering:** For meshes with vertex colors, the Three.js material `color` must be forced to pure white (`new THREE.Color(1,1,1)`) to prevent darkening.
* **Pre-Calculated Spatial Metadata:** The JSON hierarchy must contain pre-calculated `center: [x,y,z]` and `radius` bounding sphere variables for every object so the WebGL camera can fly to objects instantly without expensive on-the-fly math.
* **Precision Quantization:** The pipeline must truncate Blender's 7-decimal 32-bit floats down to reasonable millimeter precision using a GLTF post-processor, saving massive file space.

### 4. Extension Architecture (CRITICAL FOR AI AGENTS)

Do not rely on memory or on this file for the details; read the sources of truth:

* **Standing notes & footguns:** `messageboard/notes.md` (environment quirks, selector stability, `PanelShell`/`Tabs`, active tasks on `messageboard/board.md`).
* **Why:** `docs/adr/` (start with 0001: microkernel + blackboard; check `docs/adr/README.md` for newer records like 0015–0016).
* **Check assumptions first:** Before moving or adding code, list the assumptions it carries and check them against the ADRs; report conflicts before coding.
* **App map & rendered slots:** `docs/ARCHITECTURE.md` ("Extension contract" — some declared slots have no host yet).
* **Dataset bundles & pipeline:** `docs/BUNDLES.md` and `docs/PIPELINE.md` (`bundles/<name>/`, `pipeline/run.py`, `pipeline/methods.py`).
* **Contract:** `ExtensionManifest` in `src/types/engine.ts` (`@core/types`). An extension appears in the UI only by declaring contributions there; never hardcode extension UI into core files.
* **Extension names = dataset names:** `openstax`, `wikipedia`, `wikidata`, `fipat`, `zanatomy`, `enigma`, `yeo`. Not topic names (`knowledge`, `circuits`, `connectome`).
* **Enforced:** run lint on touched files before finishing. Core importing an extension, an extension importing another extension, or an extension importing private `src/` paths instead of `@core/{types,store,ui}` is an error (`eslint-rules/extension-boundaries.js`); raw colors in `style` props are a warning (use theme tokens).
* **Not enforced, still required:** core files use generic names (`entityId`, `targetBounds`), never biological ones. Cross-extension coordination goes through `@core/store` and canonical keys.
