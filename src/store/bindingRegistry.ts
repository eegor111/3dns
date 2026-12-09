import { getEntityIdsByStructure } from './entityLinks'
import { hierarchyData } from './entityRegistry'
import { findNodeAndPath } from '../utils/treeUtils'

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
  /** Unique identifier for the binding (e.g. 'source.map_to_heart') */
  id: string
  /** Variable ID registered in variableRegistry */
  variableId: string
  /** Canonical FIPAT structure key (e.g. 'TA2:3932' = Heart, 'TNA:5769' = Thalamus) */
  structureKey: string
  /** Optional side filter; omit to target all meshes of the structure key */
  side?: 'left' | 'right'
  /** Visual property channel driven by this binding */
  channel: VisualChannel
  /** Expected input domain of the variable [min, max] */
  valueRange: [number, number]
  /** Target output range for the visual channel (default [0.4, 2.0] for brightness) */
  outputRange?: [number, number]
  /** Plain sentence on what this structure lighting up means (shown in the Inspector) */
  description?: string
  /** Extension ID owning this binding (for lifecycle management) */
  ownerExtensionId?: string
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
export function registerBinding(binding: SimulationBinding, ownerExtensionId?: string): void {
  const entry: SimulationBinding = {
    ...binding,
    ownerExtensionId: ownerExtensionId ?? binding.ownerExtensionId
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
 * Remove all bindings owned by a given extension ID.
 */
export function unregisterBindingsForExtension(ownerExtensionId: string): void {
  let changed = false
  for (const [id, binding] of bindings.entries()) {
    if (binding.ownerExtensionId === ownerExtensionId) {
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
 * Get all bindings targeting a specific structure key (optionally filtered by side).
 */
export function getBindingsForStructure(structureKey: string, side?: 'left' | 'right'): SimulationBinding[] {
  const result: SimulationBinding[] = []
  for (const b of bindings.values()) {
    if (b.structureKey === structureKey && (side === undefined || b.side === side)) {
      result.push(b)
    }
  }
  return result
}

/**
 * All bindings that drive an entity: bound to its structure key directly, or to a group it sits in
 * (e.g. a chamber inside a bound "Heart" group). Works for any entity ID from any source.
 */
export function getBindingsForEntity(entityId: string | null): SimulationBinding[] {
  if (!entityId || bindings.size === 0) return []
  const match = findNodeAndPath(hierarchyData, entityId)
  const lineage = new Set<string>([entityId])
  if (match) {
    lineage.add(match.node?.id)
    for (const ancestor of match.path ?? []) if (ancestor?.id) lineage.add(ancestor.id)
  }
  const result: SimulationBinding[] = []
  for (const b of bindings.values()) {
    const ids = getEntityIdsByStructure(b.structureKey, b.side)
    if (ids.some((id) => lineage.has(id))) result.push(b)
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
