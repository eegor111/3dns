/**
 * Domain-blind registry for simulation-to-visual bindings.
 *
 * A binding links a numeric simulation variable to an atlas entity's visual channel
 * (brightness, opacity, tint) over a defined numerical domain and output range.
 *
 * Evaluated per-frame inside useFrame without triggering React re-renders.
 */

export type VisualChannel = 'brightness' | 'opacity' | 'tint'

export interface SimulationBinding {
  /** Unique identifier for the binding (e.g. 'circuits.map_to_heart') */
  id: string
  /** Variable ID registered in variableRegistry */
  variableId: string
  /** Target entity ID / structure key in the atlas */
  structureKey: string
  /** Visual property channel driven by this binding */
  channel: VisualChannel
  /** Expected input domain of the variable [min, max] */
  valueRange: [number, number]
  /** Target output range for the visual channel (default [0.4, 2.0] for brightness) */
  outputRange?: [number, number]
  /** Module ID owning this binding (for lifecycle management) */
  ownerModuleId?: string
}

const bindings = new Map<string, SimulationBinding>()
const listeners = new Set<() => void>()
let bindingRevision = 0

function notify(): void {
  bindingRevision++
  for (const listener of listeners) {
    listener()
  }
}

/**
 * Register a simulation-to-visual binding.
 */
export function registerBinding(binding: SimulationBinding, ownerModuleId?: string): void {
  const entry: SimulationBinding = {
    ...binding,
    ownerModuleId: ownerModuleId ?? binding.ownerModuleId
  }
  bindings.set(entry.id, entry)
  notify()
}

/**
 * Unregister a single binding by its ID.
 */
export function unregisterBinding(id: string): void {
  if (bindings.delete(id)) {
    notify()
  }
}

/**
 * Remove all bindings owned by a given module ID.
 */
export function unregisterBindingsForModule(ownerModuleId: string): void {
  let changed = false
  for (const [id, binding] of bindings.entries()) {
    if (binding.ownerModuleId === ownerModuleId) {
      bindings.delete(id)
      changed = true
    }
  }
  if (changed) {
    notify()
  }
}

/**
 * Retrieve a binding by ID.
 */
export function getBinding(id: string): SimulationBinding | undefined {
  return bindings.get(id)
}

/**
 * Get all currently registered bindings.
 */
export function getAllBindings(): SimulationBinding[] {
  return Array.from(bindings.values())
}

/**
 * Get all bindings targeting a specific structure key.
 */
export function getBindingsForStructure(structureKey: string): SimulationBinding[] {
  const result: SimulationBinding[] = []
  for (const b of bindings.values()) {
    if (b.structureKey === structureKey) result.push(b)
  }
  return result
}

/**
 * Get all bindings listening to a specific simulation variable.
 */
export function getBindingsForVariable(variableId: string): SimulationBinding[] {
  const result: SimulationBinding[] = []
  for (const b of bindings.values()) {
    if (b.variableId === variableId) result.push(b)
  }
  return result
}

/**
 * Current revision number, incremented whenever bindings change.
 */
export function getBindingRevision(): number {
  return bindingRevision
}

/**
 * Subscribe to binding registration changes (add/remove).
 */
export function subscribeToBindings(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * Reset all registered bindings (primarily for tests).
 */
export function clearBindings(): void {
  bindings.clear()
  notify()
}
