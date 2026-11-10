# Inspector card links, pinned panels, shared hover

## Background

3DNS is a React/R3F anatomy atlas: a microkernel core with extensions in `src/modules/`, meeting
on a Zustand blackboard (`useStore`). The agreed design (ADR 0007) makes Explorer (left) and
Inspector (right) the home base. Every other extension contributes a small Inspector card with
its most interesting rows, linking to its full panel or canvas, so turning extensions off keeps
the rest coherent.

Hover should feel identical in every list: highlight in 3D at once, x-ray only after a short
rest. The Explorer's version was tuned by hand and feels smooth; reuse it, don't redesign it.

Extensions must not import each other (enforced by `eslint-rules/module-boundaries.js`); they
meet on the blackboard.

## Goal

Make Inspector cards a coherent "sampler" of every extension, and make hover behave the same
everywhere.

## Steps

1. **Card links.** Add an optional `opens` field to `InspectorContribution` in
   `src/types/engine.ts`, naming the sidebar panel or canvas the card belongs to. In
   `src/modules/inspector/InspectorPanel.tsx`:
   - the card title becomes a link that opens that panel or canvas (see how `src/App.tsx` and
     `src/store/layoutStore.ts` switch panels and `activeCanvasId`);
   - add a footer link like "Open in Connectome →";
   - fill in `opens` for the connectome, circuits and knowledge cards where it makes sense.
2. **Collapsible cards.** Each card header collapses; remembered per card id in persisted layout
   state.
3. **Pinned activity bar order.** Replace the hardcoded `defaultOrder` list in `src/App.tsx`
   (core knowing extension names) with an `order` or `pinned` field on sidebar panel
   contributions. Explorer goes top-left, Inspector top-right. Update the Known debt section of
   `docs/ARCHITECTURE.md`.
4. **Shared hover action in core.** `hoverFromExplorer` in
   `src/modules/explorer/ExplorerPanel.tsx`:
   - sets `hoveredNodeId` immediately;
   - starts the x-ray isolate (`previewNodeId`) only after the pointer rests for
     `useExplorerPrefs.hoverRestMs`;
   - once the x-ray is on, retargets instead of turning off and on.

   Move this into a core blackboard action (e.g. `hoverEntity(id)` in `src/store/useStore.ts`)
   and move the rest-delay preference to core (keep the existing persisted value working). Keep
   the slider in Settings, under core or Explorer. Explorer rows and guide lines, Inspector card
   rows and 2D graph node hovers should all use it.
5. **First example:** the connectome card (`src/modules/connectome/ConnectomeInspectorCard.tsx`):
   - at most 5 partner rows, then "N more" linking to the Connectome panel;
   - hovering a row uses the shared hover action;
   - clicking a row selects it.

## Done when

- `npx tsc --noEmit -p .` passes.
- Lint shows no new errors in touched files (compare against `git show HEAD:<file>`).
- `docs/ARCHITECTURE.md` describes the card contract: `opens`, a budget of 3–5 rows, hover and
  click behaviour.

Don't run the app or browser tests; the maintainer tests by hand. Don't commit.
