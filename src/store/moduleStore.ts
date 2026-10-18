import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useMemo } from 'react'
import type { AppModule } from '../types/module'

interface ModuleState {
  registeredModules: Record<string, AppModule>;
  activeModules: Record<string, boolean>;
  
  registerModule: (module: AppModule, defaultActive?: boolean) => void;
  toggleModule: (id: string) => void;
  getActiveModules: () => AppModule[];
}

export const useModuleStore = create<ModuleState>()(persist((set, get) => ({
  registeredModules: {},
  activeModules: {},
  
  registerModule: (module, defaultActive = true) => 
    set((state) => ({
      registeredModules: { ...state.registeredModules, [module.id]: module },
      activeModules: { ...state.activeModules, [module.id]: state.activeModules[module.id] ?? defaultActive }
    })),
    
  toggleModule: (id) => {
    const isActive = get().activeModules[id];
    const module = get().registeredModules[id];
    
    if (isActive && module?.onDeactivate) module.onDeactivate();
    if (!isActive && module?.onActivate) module.onActivate();
    
    set((state) => ({
      activeModules: { ...state.activeModules, [id]: !isActive }
    }));
  },
  
  getActiveModules: () => {
    const { registeredModules, activeModules } = get();
    return Object.keys(activeModules)
      .filter(id => activeModules[id])
      .map(id => registeredModules[id])
      .filter(Boolean);
  }
}), {
  name: '3dns:modules',
  // Only the on/off choices persist; module objects are registered fresh on every boot
  partialize: (state) => ({ activeModules: state.activeModules })
}));

export const useActiveModules = () => {
  const activeModules = useModuleStore(state => state.activeModules);
  const registeredModules = useModuleStore(state => state.registeredModules);
  return useMemo(() => {
    return Object.keys(activeModules)
      .filter(id => activeModules[id])
      .map(id => registeredModules[id])
      .filter(Boolean);
  }, [activeModules, registeredModules]);
};
