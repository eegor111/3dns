---
trigger: always_on
---

**Project: 3DNS (Neuro-Visualizer)**
I am building a 3D interactive explorer for the human nervous system ("Google Earth for the mind") that maps somatic experiences to neural architecture.

**The Stack & Architecture:**

- Pure static client-side app (No backend/DB).
- Frontend: React + TypeScript + Vite.
- 3D Engine: Three.js + React Three Fiber (R3F) + Drei.
- State/Controller: Zustand (State Machine).
- Layout: Rigid, VS Code-style grid using `react-resizable-panels`.
- UI Paradigm: Data-Driven UI. Custom "Engines" (Trace mode, Explore mode) export schemas that React reads to auto-generate controls in the Bottom Panel.

**Core Directives:**

1. Performance First: Always prioritize WebGL performance. Use Progressive Disclosure (LOD) and Draco compression; never render the full 100MB body mesh at once.
2. Keep it Simple: I am learning MERN/TS. Do not over-engineer solutions. Prefer clean, readable code over hyper-clever abstractions.
3. Strict Execution Rule: NEVER run terminal commands on my behalf. NEVER create or delete files unless I explicitly instruct you to. Always provide the code or commands and tell me to execute them manually.
