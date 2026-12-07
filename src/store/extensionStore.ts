import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useMemo } from 'react'
import type { ExtensionManifest } from '../types/engine'
import { registerVariable, unregisterVariablesForExtension } from './variableRegistry'
import { registerModel, unregisterModelsForExtension } from './simulationEngine'
import { registerBinding, unregisterBindingsForExtension } from './bindingRegistry'
import { registerStatementSources, unregisterStatementSources } from './statementsRegistry'

/**
 * An extension runs when its own switch is on AND everything in its `requires` runs (ADR 0013).
 * Turning a capability off therefore stops what depends on it, and turning it back on restarts them;
 * the dependents' own switches are left as the user set them.
 */
export function resolveRunning(
  registered: Record<string, ExtensionManifest>,
  active: Record<string, boolean>
): Set<string> {
  const running = new Set<string>()
  const state = new Map<string, boolean>()
  const visit = (id: string, trail: Set<string>): boolean => {
    const known = state.get(id)
    if (known !== undefined) return known
    const ext = registered[id]
    if (!ext || !active[id] || trail.has(id)) return false
    trail.add(id)
    const ok = (ext.requires ?? []).every(dep => visit(dep, trail))
    trail.delete(id)
    state.set(id, ok)
    if (ok) running.add(id)
    return ok
  }
  for (const id of Object.keys(registered)) visit(id, new Set())
  return running
}

function startExtension(extension: ExtensionManifest) {
  extension.variables?.forEach(v => registerVariable(v, extension.id))
  extension.models?.forEach(m => registerModel(m, extension.id))
  extension.bindings?.forEach(b => registerBinding(b, extension.id))
  if (extension.statements?.length) registerStatementSources(extension.statements, extension.id)
  extension.onActivate?.()
}

function stopExtension(extension: ExtensionManifest) {
  extension.onDeactivate?.()
  if (extension.variables) unregisterVariablesForExtension(extension.id)
  if (extension.models) unregisterModelsForExtension(extension.id)
  if (extension.bindings) unregisterBindingsForExtension(extension.id)
  if (extension.statements) unregisterStatementSources(extension.id)
}

interface ExtensionState {
  registeredExtensions: Record<string, ExtensionManifest>;
  /** Each extension's own on/off switch (what the user chose) */
  activeExtensions: Record<string, boolean>;

  registerExtension: (extension: ExtensionManifest, defaultActive?: boolean) => void;
  toggleExtension: (id: string) => void;
  /** Extensions that are actually running: switched on, with every requirement running */
  getActiveExtensions: () => ExtensionManifest[];
}

export const useExtensionStore = create<ExtensionState>()(persist((set, get) => ({
  registeredExtensions: {},
  activeExtensions: {},

  // Discovery registers requirements first (core/discoverExtensions.ts), so they are already known here
  registerExtension: (extension, defaultActive = true) => {
    const isActive = get().activeExtensions[extension.id] ?? defaultActive;
    const registeredExtensions = { ...get().registeredExtensions, [extension.id]: extension };
    const activeExtensions = { ...get().activeExtensions, [extension.id]: isActive };
    if (resolveRunning(registeredExtensions, activeExtensions).has(extension.id)) {
      startExtension(extension);
    }
    set({ registeredExtensions, activeExtensions });
  },

  toggleExtension: (id) => {
    const { registeredExtensions, activeExtensions } = get();
    const before = resolveRunning(registeredExtensions, activeExtensions);
    const nextActive = { ...activeExtensions, [id]: !activeExtensions[id] };
    const after = resolveRunning(registeredExtensions, nextActive);

    // Registration order is dependency order: stop dependents first, start requirements first
    const order = Object.values(registeredExtensions);
    [...order].reverse().forEach(ext => { if (before.has(ext.id) && !after.has(ext.id)) stopExtension(ext) });
    order.forEach(ext => { if (!before.has(ext.id) && after.has(ext.id)) startExtension(ext) });

    set({ activeExtensions: nextActive });
  },

  getActiveExtensions: () => {
    const { registeredExtensions, activeExtensions } = get();
    const running = resolveRunning(registeredExtensions, activeExtensions);
    return Object.values(registeredExtensions).filter(ext => running.has(ext.id));
  }
}), {
  // Keep persisted storage key so existing users retain their enabled/disabled extension choices
  name: '3dns:modules',
  version: 5,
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
    if (version < 5) {
      // AI agent became off by default; switch it off once for existing users
      active['agent'] = false;
    }
    return { activeExtensions: active };
  },
  // Only the on/off choices persist; extension objects are registered fresh on every boot
  partialize: (state) => ({ activeExtensions: state.activeExtensions })
}));

/** Extensions that are actually running (switched on, with every requirement running) */
export const useActiveExtensions = () => {
  const activeExtensions = useExtensionStore(state => state.activeExtensions);
  const registeredExtensions = useExtensionStore(state => state.registeredExtensions);
  return useMemo(() => {
    const running = resolveRunning(registeredExtensions, activeExtensions);
    return Object.values(registeredExtensions).filter(ext => running.has(ext.id));
  }, [activeExtensions, registeredExtensions]);
};

/**
 * Names of the extensions in `requires` that are not running right now (empty = all there).
 * Used to grey out single controls that only work with a capability, e.g. a 3D-only toggle.
 */
export const useMissingRequirements = (requires?: string[]): string[] => {
  const activeExtensions = useExtensionStore(state => state.activeExtensions);
  const registeredExtensions = useExtensionStore(state => state.registeredExtensions);
  const key = requires?.join('|') ?? '';
  return useMemo(() => {
    if (!key) return [];
    const running = resolveRunning(registeredExtensions, activeExtensions);
    return key.split('|')
      .filter(id => !running.has(id))
      .map(id => registeredExtensions[id]?.name || registeredExtensions[id]?.label || id);
  }, [key, activeExtensions, registeredExtensions]);
};
