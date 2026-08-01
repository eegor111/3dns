# 3DNS Engine Documentation

## What is an Engine?
In 3DNS, an "Engine" is a modular plugin bundle. Rather than treating engines as exclusive "modes" that take over the entire app (like switching from a game to a menu), engines use a **Passive Architecture**.

Engines are simply collections of UI panels and 3D scenes that get registered globally. Once registered, users can toggle these engines on and off in the **Engine Manager** (found in the right sidebar). 

When an engine is toggled **ON**:
- Its custom sidebar icons are injected into the left or right Activity Bars.
- Its bottom panel (if any) is added to the bottom layout.
- Its custom 3D scene (if any) is mounted in the main `<Canvas>`.

When toggled **OFF**, all of its components are completely unmounted, freeing up system resources.

---

## 1. The `AppEngine` Interface
Every engine must conform to the `AppEngine` interface defined in `src/types/engine.ts`:

```typescript
import { ReactNode, ElementType } from 'react';

export interface EngineSidebarPanel {
  id: string;                    // Unique ID for the panel
  icon: React.ElementType;       // A Lucide-React icon component
  label: string;                 // Tooltip label for the Activity Bar
  component: React.FC;           // The React component rendered in the sidebar
  defaultPosition: 'left' | 'right'; // Which side it should dock to
}

export interface AppEngine {
  id: string;                    // Unique ID for the engine
  name: string;                  // Display name in the Engine Manager
  description: string;           // Short description
  icon: React.ElementType;       // Icon shown in the Engine Manager
  
  // Optional: Custom tools this engine adds to the sidebars
  sidebarPanels?: EngineSidebarPanel[];
  
  // Optional: A custom panel that appears in the bottom layout
  bottomPanel?: React.FC;
  
  // Optional: Overlay menus that float above the canvas
  floatingMenu?: React.FC;
  
  // Optional: The 3D Component that mounts inside the React Three Fiber <Canvas>
  sceneComponent?: React.FC;
  
  // Optional: Lifecycle hooks triggered when the user toggles the engine
  onActivate?: () => void;
  onDeactivate?: () => void;
}
```

---

## 2. Creating a New Engine

To create a new engine, it is recommended to create a dedicated folder inside `src/engines/`.

### Example: A "Metrics" Engine
Let's build a simple engine that just adds a new panel to the left sidebar to display some text.

**1. Create the Panel Component (`src/engines/metrics/MetricsPanel.tsx`)**
```tsx
import React from 'react';

export function MetricsPanel() {
  return (
    <div style={{ padding: '15px' }}>
      <h3>Performance Metrics</h3>
      <p>This panel was injected by the Metrics Engine!</p>
    </div>
  );
}
```

**2. Define the Engine (`src/engines/metrics/index.ts`)**
```tsx
import { Activity } from 'lucide-react';
import type { AppEngine } from '../../types/engine';
import { MetricsPanel } from './MetricsPanel';

export const MetricsEngine: AppEngine = {
  id: 'metrics-engine',
  name: 'Performance Metrics',
  description: 'Displays real-time performance data.',
  icon: Activity,
  
  sidebarPanels: [
    {
      id: 'metrics-sidebar',
      icon: Activity,
      label: 'Metrics',
      component: MetricsPanel,
      defaultPosition: 'left' // Will appear in the left Activity Bar
    }
  ],
  
  // We aren't using a 3D scene or bottom panel for this simple engine
};
```

---

## 3. Registering the Engine

Once your engine is defined, you need to tell the app that it exists. 

Open `src/main.tsx` and register your engine with the `engineStore` before the app renders:

```tsx
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { useEngineStore } from './store/engineStore.ts'

// Import your new engine
import { DataPipelineEngine } from './engines/data-pipeline/index.ts'
import { MetricsEngine } from './engines/metrics/index.ts'

// Register engines
useEngineStore.getState().registerEngine(DataPipelineEngine, true) // active by default
useEngineStore.getState().registerEngine(MetricsEngine, false)     // inactive by default

createRoot(document.getElementById('root')!).render(
  <App />
)
```

> **Tip:** The `registerEngine` function takes an optional second argument: `defaultActive` (boolean). If set to `true`, the engine is turned on the moment the app loads. If `false`, the user must manually enable it in the Engine Manager.

---

## 4. Best Practices

1. **State Management:** Engines should manage their own state. Create a local Zustand store for your engine (e.g., `src/engines/my-engine/store.ts`) instead of clogging up the global `useStore.ts`.
2. **Passive 3D Scenes:** If your engine provides a `sceneComponent`, remember that it will be mounted inside the `<Canvas>` alongside the main Anatomy Models. If you want your scene to hide the anatomy models, you must instruct the user to toggle them off in the Settings Panel, or manage your scene's visibility locally.
3. **Cleanup:** If your engine creates `Object URLs` (like the Data Pipeline does for file uploads), sets up WebSockets, or uses `setInterval`, make sure to clean them up inside the engine's `onDeactivate` lifecycle hook.
