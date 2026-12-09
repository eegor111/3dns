import { create } from 'zustand'

export interface VariableSource {
  title: string
  authors?: string
  year?: number
  url?: string
  citation?: string
  doi?: string
}

export interface VariableDescriptor {
  /** Unique variable identifier (e.g. 'cardio.mean_arterial_pressure') */
  id: string
  /** Human-readable label (domain-agnostic description) */
  label: string
  /** Standard UCUM unit string (e.g. 'mm[Hg]', '1/min', 'mL', 'mV', '1') */
  unit: string
  /** Normal reference range [min, max] */
  normalRange: [number, number]
  /** Published scientific or academic literature source */
  source: VariableSource
  /** Baseline / resting default value */
  defaultValue: number
  /** Plain sentence on what this number means (shown in the Inspector) */
  description?: string
  /** Extension ID that declared ownership (writer) of this variable */
  ownerExtensionId?: string
}

// Plain object outside React for high-frequency simulation values
const simValues: Record<string, number> = {}

// Variable metadata dictionary: id -> VariableDescriptor
const registeredVariables = new Map<string, VariableDescriptor>()

// Listeners for snapshot updates
type SnapshotListener = (snapshot: Record<string, number>) => void
const snapshotListeners = new Set<SnapshotListener>()

// Reactive store for React UI snapshots (updated at calm rate, e.g. 5–10 Hz)
export const useSimSnapshotStore = create<{ snapshot: Record<string, number> }>(() => ({
  snapshot: {}
}))

/**
 * Register a variable in the core dictionary.
 * Rule: Exactly one owner (writer) per variable.
 */
export function registerVariable(descriptor: VariableDescriptor, ownerExtensionId: string): void {
  if (!descriptor.id) {
    throw new Error('Cannot register variable: missing id')
  }

  const existing = registeredVariables.get(descriptor.id)
  if (existing && existing.ownerExtensionId && existing.ownerExtensionId !== ownerExtensionId) {
    throw new Error(
      `Cannot register variable "${descriptor.id}". It is already owned by extension "${existing.ownerExtensionId}". Exactly one writer allowed per variable.`
    )
  }

  const fullDescriptor: VariableDescriptor = {
    ...descriptor,
    ownerExtensionId
  }

  registeredVariables.set(descriptor.id, fullDescriptor)

  // Initialize resting value if not already present
  if (typeof simValues[descriptor.id] === 'undefined') {
    simValues[descriptor.id] = descriptor.defaultValue
  }
}

/**
 * Unregister all variables owned by a specific extension (e.g. on extension deactivation).
 */
export function unregisterVariablesForExtension(ownerExtensionId: string): void {
  for (const [id, desc] of registeredVariables.entries()) {
    if (desc.ownerExtensionId === ownerExtensionId) {
      registeredVariables.delete(id)
      delete simValues[id]
    }
  }
}

/** Get a registered variable's metadata descriptor */
export function getVariable(id: string): VariableDescriptor | undefined {
  return registeredVariables.get(id)
}

/** Check if a variable is registered */
export function hasVariable(id: string): boolean {
  return registeredVariables.has(id)
}

/** Get all registered variable descriptors */
export function getAllVariables(): VariableDescriptor[] {
  return Array.from(registeredVariables.values())
}

/**
 * Read the current simulation value directly from the plain object (outside React).
 * Returns the defaultValue if variable is registered but not set, or undefined.
 */
export function getSimValue(id: string): number | undefined {
  if (typeof simValues[id] !== 'undefined') {
    return simValues[id]
  }
  return registeredVariables.get(id)?.defaultValue
}

/**
 * Write a simulation value to the plain object (outside React).
 * Fast, raw write. Does NOT trigger React re-renders.
 */
export function setSimValue(id: string, value: number, writerExtensionId?: string): void {
  const desc = registeredVariables.get(id)
  if (writerExtensionId && desc?.ownerExtensionId && desc.ownerExtensionId !== writerExtensionId) {
    console.warn(
      `Extension "${writerExtensionId}" attempted to write variable "${id}" owned by "${desc.ownerExtensionId}". Exactly one writer allowed.`
    )
    return
  }
  simValues[id] = value
}

/**
 * Get a shallow copy of current simulation values snapshot.
 */
export function getSimSnapshot(): Record<string, number> {
  return { ...simValues }
}

/**
 * Publish simulation snapshot to React subscribers (called at throttled rate, e.g. 5–10 Hz).
 */
export function publishSimSnapshot(): void {
  const snapshot = { ...simValues }
  useSimSnapshotStore.setState({ snapshot })
  snapshotListeners.forEach((listener) => {
    try {
      listener(snapshot)
    } catch (err) {
      console.error('Error in simulation snapshot listener:', err)
    }
  })
}

/**
 * Subscribe directly to throttled snapshot events.
 */
export function subscribeToSimSnapshot(listener: SnapshotListener): () => void {
  snapshotListeners.add(listener)
  return () => {
    snapshotListeners.delete(listener)
  }
}

/**
 * React hook to read a specific simulation variable's value from periodic UI snapshots.
 */
export function useSimValue(id: string): number | undefined {
  return useSimSnapshotStore((state) => state.snapshot[id] ?? getVariable(id)?.defaultValue)
}

/**
 * Reset all registered variables and values (useful for tests).
 */
export function clearVariableRegistry(): void {
  registeredVariables.clear()
  for (const key of Object.keys(simValues)) {
    delete simValues[key]
  }
}

/**
 * React hook to read the full simulation snapshot.
 */
export function useSimSnapshot(): Record<string, number> {
  return useSimSnapshotStore((state) => state.snapshot)
}
