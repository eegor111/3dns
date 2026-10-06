---
trigger: always_on
---

IF YOU SEE THIS WORKSPACE RULE, IGNORE WSL, WE ARE DOING A DIFFERENT PROJECT.

**Project: 3DNS (Neuro-Visualizer)**
I am building a 3D interactive explorer for the human nervous system ("Google Earth for the mind") that maps somatic experiences to neural architecture.

**The Stack & Architecture:**

- Pure static client-side app (No backend/DB).
- Frontend: React + TypeScript + Vite.
- 3D Engine: Three.js + React Three Fiber (R3F) + Drei.
- State/Controller: Zustand (State Machine).
- Layout: Rigid, VS Code-style grid using `react-resizable-panels`.
- UI Paradigm: "Core + Modules" (Data-Driven UI). The UI Shell is a dumb layout grid. All features (3D Viewer, Explorer, Inspector) are independent Modules that plug into a central Registry and only communicate by reading/writing to the Zustand Blackboard.

**Core Directives:**

1. Performance First: Always prioritize WebGL performance. Use Progressive Disclosure (LOD) and Draco compression; never render the full 100MB body mesh at once.
2. Keep it Simple: I am learning MERN/TS. Do not over-engineer solutions. Prefer clean, readable code over hyper-clever abstractions.
3. Strict Execution Rule: NEVER run terminal commands on my behalf. NEVER create or delete files unless I explicitly instruct you to. Always provide the code or commands and tell me to execute them manually.

**Architectural Laws (Dumb Code, Smart Data):**

1. No hardcoded biology: All relationships must be driven by static JSON files (Topological Graphs for connections, Parameter Maps for sensitivities, Ontologies for definitions). 
2. Module Isolation: Modules (like the 3D Canvas or Explorer) must never speak directly to each other. They communicate exclusively through shared variables in the Zustand State.

**Z-Anatomy & Three.js Quirks (DO NOT FORGET):**

1. Naming Bug: Three.js `GLTFLoader` sanitizes object names (replaces spaces with underscores). To match JSON IDs, the code must ALWAYS read `child.userData.name` (the original Blender name), not `child.name`.
2. Black Mesh Bug: Z-Anatomy relies heavily on Vertex Colors. If a mesh has vertex colors, the Three.js material base color must be forced to pure white `new THREE.Color(1,1,1)` so it doesn't darken the vertex colors. If it lacks vertex colors, the original baked material color must be preserved.
3. Hidden Folders: In Blender, Z-Anatomy does not use Empties for grouping. It uses hidden meshes as parent folders. Python export scripts must NEVER skip hidden objects entirely; they must be parsed and tagged as `"folder"` in the JSON hierarchy so the UI tree doesn't flatten.
