import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useMemo } from 'react'
import type { AppModule } from '../types/module'
import { registerVariable, unregisterVariablesForModule } from './variableRegistry'
import { registerModel, unregisterModelsForModule } from './simulationEngine'
import { registerBinding, unregisterBindingsForModule } from './bindingRegistry'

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
  
  registerModule: (module, defaultActive = true) => {
    const isActive = get().activeModules[module.id] ?? defaultActive;
    if (isActive) {
      if (module.variables) {
        module.variables.forEach(v => registerVariable(v, module.id));
      }
      if (module.models) {
        module.models.forEach(m => registerModel(m, module.id));
      }
      if (module.bindings) {
        module.bindings.forEach(b => registerBinding(b, module.id));
      }
      if (module.onActivate) {
        module.onActivate();
      }
    }
    set((state) => ({
      registeredModules: { ...state.registeredModules, [module.id]: module },
      activeModules: { ...state.activeModules, [module.id]: isActive }
    }));
  },
    
  toggleModule: (id) => {
    const isActive = get().activeModules[id];
    const module = get().registeredModules[id];
    
    if (isActive) {
      if (module?.onDeactivate) module.onDeactivate();
      if (module?.variables) unregisterVariablesForModule(id);
      if (module?.models) unregisterModelsForModule(id);
      if (module?.bindings) unregisterBindingsForModule(id);
    } else {
      if (module?.variables) {
        module.variables.forEach(v => registerVariable(v, module.id));
      }
      if (module?.models) {
        module.models.forEach(m => registerModel(m, module.id));
      }
      if (module?.bindings) {
        module.bindings.forEach(b => registerBinding(b, module.id));
      }
      if (module?.onActivate) module.onActivate();
    }
    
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
