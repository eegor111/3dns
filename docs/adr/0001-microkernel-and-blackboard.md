# 0001. Microkernel modules communicating through a blackboard

- Status: Accepted
- Date: 2026-10-14 (recording a decision already in place)

## Context

3DNS is a single-page desktop-class explorer, not a classic client/server app. Most of
its features (camera tools, connectome, explorer tree, inspector, agent) are independent
lenses on the same shared situation: which entity is selected, hovered, framed, visible.
Features are added and dropped often, and some are heavy (3D scenes, graph engines),
so the user must be able to switch them off and reclaim resources.

## Decision

1. **Microkernel (plugin) architecture.** A small, domain-agnostic **core**
   (`App.tsx`, `src/components`, `src/store`, `src/theme`, `src/types`, `src/utils`,
   `src/services`) hosts **modules** (`src/modules/<name>/`).
2. **Contribution slots.** A module never edits the core to appear in the UI. It declares
   what it contributes through its `AppModule` manifest (`src/types/engine.ts`): sidebar
   panels, canvases, bottom panels, scene components, inspector cards, commands,
   settings. Core hosts render whatever active modules declare.
   Precedent: VS Code contribution points, Blender add-on panels.
3. **Blackboard.** Modules never talk to each other directly. Shared situational state
   lives in core Zustand stores (`src/store/useStore.ts` and siblings); modules read and
   write it there and keep their private state in their own store.
4. **Composition root.** `src/main.tsx` is the only file that knows the concrete module
   list; it registers them with `moduleStore`.

## Consequences

- Any module can be disabled or deleted without breaking another.
- Core cannot depend on a module. If core needs a value a module owns (e.g. a render
  setting), that value belongs in a core store, not the module's.
- Enforced by `npm run lint` via `eslint-rules/module-boundaries.js`: core importing a
  module and module-to-module imports are errors.
- The cost is indirection: coordination that would be one import becomes a blackboard
  field, so blackboard fields must stay few, generic (`entityId`, `targetBounds`) and
  documented in the type.
