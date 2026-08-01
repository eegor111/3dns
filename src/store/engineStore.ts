import { create } from 'zustand'
import type { AppEngine } from '../types/engine'

interface EngineState {
  registeredEngines: Record<string, AppEngine>;
  activeEngines: Record<string, boolean>;
  
  registerEngine: (engine: AppEngine, defaultActive?: boolean) => void;
  toggleEngine: (id: string) => void;
  getActiveEngines: () => AppEngine[];
}

export const useEngineStore = create<EngineState>((set, get) => ({
  registeredEngines: {},
  activeEngines: {},
  
  registerEngine: (engine, defaultActive = true) => 
    set((state) => ({
      registeredEngines: { ...state.registeredEngines, [engine.id]: engine },
      activeEngines: { ...state.activeEngines, [engine.id]: state.activeEngines[engine.id] ?? defaultActive }
    })),
    
  toggleEngine: (id) => {
    const isActive = get().activeEngines[id];
    const engine = get().registeredEngines[id];
    
    if (isActive && engine?.onDeactivate) engine.onDeactivate();
    if (!isActive && engine?.onActivate) engine.onActivate();
    
    set((state) => ({
      activeEngines: { ...state.activeEngines, [id]: !isActive }
    }));
  },
  
  getActiveEngines: () => {
    const { registeredEngines, activeEngines } = get();
    return Object.keys(activeEngines)
      .filter(id => activeEngines[id])
      .map(id => registeredEngines[id])
      .filter(Boolean);
  }
}));
