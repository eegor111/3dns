import { getSimValue, setSimValue, getVariable, publishSimSnapshot, type VariableSource } from './variableRegistry'
import { useStore } from './useStore'

export type EvidenceGrade = 'high' | 'moderate' | 'low' | 'very_low' | 'ungraded'

export interface ModelParameter {
  id: string
  label: string
  value: number
  unit: string // Standard UCUM
  source: VariableSource
  grade?: EvidenceGrade
  description?: string
}

export interface SimulationModel<TState = Record<string, number>> {
  id: string
  label: string
  description?: string
  ownerExtensionId?: string
  /** Variable IDs consumed as inputs */
  inputs: string[]
  /** Variable IDs produced as outputs */
  outputs: string[]
  /** Published, sourced parameters */
  parameters: Record<string, ModelParameter>
  /** Initial internal state at t = 0 */
  initialState: TState
  /**
   * Pure step function: computes next internal state and outputs.
   * MUST NOT perform side effects, mutations of arguments, or read external stores.
   */
  step: (
    state: Readonly<TState>,
    dt: number,
    inputs: Readonly<Record<string, number>>,
    parameters: Readonly<Record<string, number>>
  ) => {
    nextState: TState
    outputs: Record<string, number>
  }
}

export interface ScenarioEvent {
  time: number // Time in seconds when the event fires
  targetId: string // Target variable or event ID
  value: number // Target value or delta
  description?: string
}

export interface SimulationScenario {
  id: string
  label: string
  duration?: number
  initialVariables?: Record<string, number>
  events: ScenarioEvent[]
}

// ---------------------------------------------------------------------------
// Engine State (Managed in memory outside React)
// ---------------------------------------------------------------------------

// Registered models in fixed order: modelId -> SimulationModel
const registeredModels = new Map<string, SimulationModel<Record<string, number>>>()

// Current internal states of running models: modelId -> state
const modelStates = new Map<string, Record<string, number>>()

// Active scenario (if any)
let currentScenario: SimulationScenario | null = null

// Engine current time
let engineTime = 0

/**
 * Register a simulation model in the core engine.
 */
export function registerModel(model: SimulationModel<Record<string, number>>, ownerExtensionId?: string): void {
  if (!model.id) {
    throw new Error('Cannot register simulation model: missing id')
  }
  const fullModel: SimulationModel<Record<string, number>> = {
    ...model,
    ownerExtensionId: ownerExtensionId ?? model.ownerExtensionId
  }
  registeredModels.set(model.id, fullModel)
  modelStates.set(model.id, JSON.parse(JSON.stringify(model.initialState)))
}

/**
 * Unregister a simulation model.
 */
export function unregisterModel(modelId: string): void {
  registeredModels.delete(modelId)
  modelStates.delete(modelId)
}

/**
 * Unregister all models owned by a specific extension.
 */
export function unregisterModelsForExtension(ownerExtensionId: string): void {
  for (const [id, model] of registeredModels.entries()) {
    if (model.ownerExtensionId === ownerExtensionId) {
      registeredModels.delete(id)
      modelStates.delete(id)
    }
  }
}

/** Get a registered model by ID */
export function getModel(modelId: string): SimulationModel<Record<string, number>> | undefined {
  return registeredModels.get(modelId)
}

/** Get all registered models in registration order */
export function getAllModels(): SimulationModel<Record<string, number>>[] {
  return Array.from(registeredModels.values())
}

/** Get internal state of a model */
export function getModelState(modelId: string): Record<string, number> | undefined {
  return modelStates.get(modelId)
}

/** Set the active simulation scenario */
export function setScenario(scenario: SimulationScenario | null): void {
  currentScenario = scenario
  resetSimulation()
}

/** Get current active scenario */
export function getScenario(): SimulationScenario | null {
  return currentScenario
}

/**
 * Reset all models and simulation values to initial/scenario baseline.
 */
export function resetSimulation(): void {
  engineTime = 0

  // 1. Reset model internal states to their initial state
  for (const [id, model] of registeredModels.entries()) {
    modelStates.set(id, JSON.parse(JSON.stringify(model.initialState)))
  }

  // 2. Reset scenario initial variables if specified
  if (currentScenario?.initialVariables) {
    for (const [varId, val] of Object.entries(currentScenario.initialVariables)) {
      setSimValue(varId, val)
    }
  }

  // 3. Initialize model outputs at t = 0 from their initial state
  for (const model of registeredModels.values()) {
    const paramValues: Record<string, number> = {}
    for (const [key, param] of Object.entries(model.parameters)) {
      paramValues[key] = param.value
    }
    const initState = modelStates.get(model.id) ?? model.initialState
    const result = model.step(initState, 0, {}, paramValues)
    for (const [outId, outVal] of Object.entries(result.outputs)) {
      setSimValue(outId, outVal, model.ownerExtensionId)
    }
  }
}

/**
 * Advance simulation by one fixed timestep dt.
 * Purely steps all registered models in fixed order.
 */
export function stepSimulation(dt: number, currentTime: number): void {
  if (dt <= 0) return
  const prevTime = engineTime
  engineTime = currentTime

  // Apply scenario events that fall within [prevTime, currentTime)
  if (currentScenario && currentScenario.events.length > 0) {
    for (const event of currentScenario.events) {
      if (event.time >= prevTime - 1e-9 && event.time < currentTime - 1e-9) {
        setSimValue(event.targetId, event.value)
      }
    }
  }

  // Fast physiological control loops require substeps when clock advances in macroscopic ticks (> 0.2s)
  const maxSubDt = 0.2
  const subCount = dt > maxSubDt ? Math.ceil(dt / maxSubDt) : 1
  const subDt = dt / subCount

  for (let s = 0; s < subCount; s++) {
    // Execute models in fixed order
    for (const model of registeredModels.values()) {
      // 1. Collect inputs (graceful degradation: missing extensions yield default resting value)
      const inputs: Record<string, number> = {}
      for (const inputId of model.inputs) {
        inputs[inputId] = getSimValue(inputId) ?? getVariable(inputId)?.defaultValue ?? 0
      }

      // 2. Collect parameter values
      const paramValues: Record<string, number> = {}
      for (const [key, param] of Object.entries(model.parameters)) {
        paramValues[key] = param.value
      }

      const currentState = modelStates.get(model.id) ?? model.initialState

      // 3. Pure step
      const result = model.step(currentState, subDt, inputs, paramValues)

      // 4. Update state & outputs
      modelStates.set(model.id, result.nextState)
      for (const [outId, outVal] of Object.entries(result.outputs)) {
        setSimValue(outId, outVal, model.ownerExtensionId)
      }
    }
  }
}

/**
 * Reset all registered models and engine state (useful for tests).
 */
export function clearSimulationEngine(): void {
  registeredModels.clear()
  modelStates.clear()
  currentScenario = null
  engineTime = 0
}

/**
 * Seek to a specific target time.
 * Replays simulation from start (t = 0) deterministically to ensure 100% reproducible state.
 */
export function seekSimulation(targetTime: number): void {
  const clampedTarget = Math.max(0, targetTime)
  const baseDt = useStore.getState().fixedTimestep > 0 ? useStore.getState().fixedTimestep : 0.05
  // Adapt seek stepping for long durations (e.g. 24h) to avoid freezing UI while maintaining sub-step accuracy
  const seekDt = clampedTarget > 60 ? Math.max(baseDt, Math.min(60.0, clampedTarget / 500)) : baseDt

  // 1. Reset engine to start
  resetSimulation()

  // 2. Re-simulate in seekDt steps up to targetTime
  let t = 0
  while (t + seekDt <= clampedTarget + 1e-9) {
    t += seekDt
    stepSimulation(seekDt, t)
  }

  // Handle residual fraction
  const remaining = clampedTarget - t
  if (remaining > 1e-6) {
    stepSimulation(remaining, clampedTarget)
  }

  engineTime = clampedTarget
  publishSimSnapshot()
}
