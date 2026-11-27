import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useMemo } from 'react'
import type { ExtensionManifest } from '../types/engine'
import { registerVariable, unregisterVariablesForExtension } from './variableRegistry'
import { registerModel, unregisterModelsForExtension } from './simulationEngine'
import { registerBinding, unregisterBindingsForExtension } from './bindingRegistry'

interface ExtensionState {
  registeredExtensions: Record<string, ExtensionManifest>;
  activeExtensions: Record<string, boolean>;

  registerExtension: (extension: ExtensionManifest, defaultActive?: boolean) => void;
  toggleExtension: (id: string) => void;
  getActiveExtensions: () => ExtensionManifest[];
}

export const useExtensionStore = create<ExtensionState>()(persist((set, get) => ({
  registeredExtensions: {},
  activeExtensions: {},

  registerExtension: (extension, defaultActive = true) => {
    const isActive = get().activeExtensions[extension.id] ?? defaultActive;
    if (isActive) {
      if (extension.variables) {
        extension.variables.forEach(v => registerVariable(v, extension.id));
      }
      if (extension.models) {
        extension.models.forEach(m => registerModel(m, extension.id));
      }
      if (extension.bindings) {
        extension.bindings.forEach(b => registerBinding(b, extension.id));
      }
      if (extension.onActivate) {
        extension.onActivate();
      }
    }
    set((state) => ({
      registeredExtensions: { ...state.registeredExtensions, [extension.id]: extension },
      activeExtensions: { ...state.activeExtensions, [extension.id]: isActive }
    }));
  },

  toggleExtension: (id) => {
    const isActive = get().activeExtensions[id];
    const extension = get().registeredExtensions[id];

    if (isActive) {
      if (extension?.onDeactivate) extension.onDeactivate();
      if (extension?.variables) unregisterVariablesForExtension(id);
      if (extension?.models) unregisterModelsForExtension(id);
      if (extension?.bindings) unregisterBindingsForExtension(id);
    } else {
      if (extension?.variables) {
        extension.variables.forEach(v => registerVariable(v, extension.id));
      }
      if (extension?.models) {
        extension.models.forEach(m => registerModel(m, extension.id));
      }
      if (extension?.bindings) {
        extension.bindings.forEach(b => registerBinding(b, extension.id));
      }
      if (extension?.onActivate) extension.onActivate();
    }

    set((state) => ({
      activeExtensions: { ...state.activeExtensions, [id]: !isActive }
    }));
  },

  getActiveExtensions: () => {
    const { registeredExtensions, activeExtensions } = get();
    return Object.keys(activeExtensions)
      .filter(id => activeExtensions[id])
      .map(id => registeredExtensions[id])
      .filter(Boolean);
  }
}), {
  // Keep persisted storage key so existing users retain their enabled/disabled extension choices
  name: '3dns:modules',
  version: 4,
  migrate: (persisted, version) => {
    const legacy = persisted as { activeExtensions?: Record<string, boolean>; activeModules?: Record<string, boolean> } | undefined;
    const active = { ...(legacy?.activeExtensions ?? legacy?.activeModules ?? {}) };
    if (version < 2 && 'viewer-3d' in active) {
      if (!('threejs' in active)) active['threejs'] = active['viewer-3d'];
      delete active['viewer-3d'];
    }
    if (version < 3) {
      delete active['explorer'];
      delete active['inspector'];
    }
    if (version < 4) {
      delete active['connectome'];
    }
    return { activeExtensions: active };
  },
  // Only the on/off choices persist; extension objects are registered fresh on every boot
  partialize: (state) => ({ activeExtensions: state.activeExtensions })
}));

export const useActiveExtensions = () => {
  const activeExtensions = useExtensionStore(state => state.activeExtensions);
  const registeredExtensions = useExtensionStore(state => state.registeredExtensions);
  return useMemo(() => {
    return Object.keys(activeExtensions)
      .filter(id => activeExtensions[id])
      .map(id => registeredExtensions[id])
      .filter(Boolean);
  }, [activeExtensions, registeredExtensions]);
};
