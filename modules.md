# 3DNS Modules

A **module** is a plugin bundle that contributes UI and behaviour to the core shell.
The core shell (`src/App.tsx`, `src/components/`, `src/store/`, `src/theme/`) contains no
domain logic; it only renders whatever the active modules contribute.

**Source of truth:** the `AppModule` interface in `src/types/engine.ts`
(re-exported from `src/types/module.ts`). If this document and the type disagree, the type wins.

---

## 1. Registering a module

Modules live in `src/modules/<name>/` and export an `AppModule` from `index.ts`.
They are registered in `src/main.tsx` before render:

```ts
useModuleStore.getState().registerModule(CameraModule)          // active by default
useModuleStore.getState().registerModule(SomeModule, false)     // starts disabled
```

Users toggle modules on and off in the Modules panel. Toggling calls the module's
`onActivate` / `onDeactivate` (see `src/store/moduleStore.ts`), and every surface below
mounts or unmounts the module's contributions.

---

## 2. Contribution slots

| Slot | What it is | Rendered by |
| :--- | :--- | :--- |
| `sidebarPanels` | Tabs in the left/right activity bars | `App.tsx` |
| `canvases` | Alternate center viewports (e.g. 2D graph) | `App.tsx` (viewport dropdown) |
| `bottomPanel` / `bottomPanels` | Tabs in the bottom panel | `App.tsx` |
| `floatingControls` | HUD floating over the 3D canvas | `App.tsx` |
| `sceneComponent` | R3F component mounted inside `<Canvas>` | `App.tsx` |
| `inspectorContributions` | Cards in the Inspector for the selected entity | `modules/inspector/InspectorPanel.tsx` |
| `commands` (context `entity-context-menu`) | Right-click menu on entities | `components/EntityContextMenu.tsx` |
| `settingsSection` | A tab in the Settings modal (gear button, Ctrl+,). Prefer `settings` (data, see `src/types/settings.ts`) over `component` | `components/settings/SettingsModal.tsx` |
| `onActivate` / `onDeactivate` | Lifecycle hooks | `store/moduleStore.ts` |

**Declared but not yet rendered by any host** (as of 2026-10-14):
`floatingMenu`, `overlayComponent`, `init`, and `commands` with the
contexts `canvas-context-menu`, `floating-toolbar`, `command-palette`, `sidebar-header`.
Declaring them is harmless but has no visible effect until a host consumes them.

---

## 3. Rules

Rules 2 and 3 are enforced by `npm run lint` (`eslint-rules/module-boundaries.js`):
core importing a module, or a module importing another module, is a lint error.
Raw colors in `style` props are a lint warning (use theme tokens).

1. **State:** a module owns its state in a local Zustand store
   (`src/modules/<name>/<name>Store.ts`).
2. **No cross-module imports:** a module never imports another module's store or components.
   Cross-module coordination goes through the shared blackboard in `src/store/useStore.ts`
   (`selectedNodeId`, `hoveredNodeId`, `targetBounds`, ...).
3. **Core stays domain-agnostic:** core files use generic names (`entityId`, `targetBounds`,
   `dataset`), never biological ones.
4. **Scenes are passive:** a `sceneComponent` mounts alongside the main entity models; it
   must not assume it owns the canvas.
5. **Clean up:** anything a module allocates (object URLs, sockets, intervals, GPU buffers)
   is released in `onDeactivate`.

---

## 4. Minimal example

```ts
// src/modules/metrics/index.ts
import { Activity } from 'lucide-react'
import type { AppModule } from '../../types/engine'
import { MetricsPanel } from './MetricsPanel'

export const MetricsModule: AppModule = {
  id: 'metrics',
  name: 'Performance Metrics',
  description: 'Displays real-time performance data.',
  icon: Activity,
  sidebarPanels: [
    { id: 'metrics', icon: Activity, label: 'Metrics', component: MetricsPanel, defaultPosition: 'left' }
  ]
}
```
