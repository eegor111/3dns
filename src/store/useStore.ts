import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { hierarchyData } from './entityRegistry'
import { findNodeAndPath } from '../utils/treeUtils'
import { publishSimSnapshot } from './variableRegistry'
import { stepSimulation, seekSimulation, resetSimulation } from './simulationEngine'

/** Shared empty list, so "no group" compares equal without re-renders */
const NO_IDS: string[] = []

export type TransportState = 'stopped' | 'playing' | 'paused' | 'seeking'
export type TickCallback = (dt: number, currentTime: number) => void
export type StepCallback = () => void

interface AppState {
  // Core Blackboard: Focus, Selection & Visibility
  selectedNodeId: string | null
  selectedNodePath: string[]
  /** Extra entities selected together with `selectedNodeId` (e.g. multi-region networks or groups) */
  selectedGroupIds: string[]
  hoveredNodeId: string | null
  /** Extra entities lit together with `hoveredNodeId`, e.g. everything under a hovered Explorer folder */
  hoveredGroupIds: string[]
  /** Entity the user is previewing from a list (not the 3D viewport); drives the view cutaway while nothing is selected */
  previewNodeId: string | null
  /** Extra entities isolated together with `previewNodeId` (same meaning as `hoveredGroupIds`) */
  previewGroupIds: string[]
  /** Multiple entities marked/highlighted simultaneously by an active extension (e.g. a network or topic) */
  markedEntityIds: string[]
  /** Entity IDs explicitly hidden by the user (shared between Explorer and viewports) */
  hiddenNodeIds: string[]
  /** How long the pointer rests on an item before the 3D view isolates it in x-ray (ms) */
  hoverRestMs: number
  /** When true (e.g. while a viewport camera is moving), new hover highlights/previews are ignored */
  hoverSuspended: boolean
  /** Linked entities (same group key, e.g. left + right copies) select and hover together. See entityLinks.ts */
  linkEntities: boolean

  // Spatial Framing Hint (generic, viewport-agnostic)
  targetBounds: { center: [number, number, number], radius: number } | null
  /** World-space bounding boxes of loaded entity sources (keyed by source id); keeps the camera pivot inside them */
  entityBounds: Record<string, { min: [number, number, number], max: [number, number, number] }>

  // Core Clock / Transport State
  currentTime: number
  speed: number
  transportState: TransportState
  fixedTimestep: number
  hasPlayableContent: boolean

  // Actions
  setHoverRestMs: (ms: number) => void
  setHoverSuspended: (suspended: boolean) => void
  setSelectedNodeId: (id: string | null, groupIds?: string[]) => void
  setHoveredNodeId: (id: string | null, groupIds?: string[]) => void
  setPreviewNodeId: (id: string | null, groupIds?: string[]) => void
  hoverEntity: (id: string | null, groupIds?: string[]) => void
  setMarkedEntityIds: (ids: string[]) => void
  setTargetBounds: (bounds: { center: [number, number, number], radius: number } | null) => void
  setEntityBounds: (sourceId: string, bounds: { min: [number, number, number], max: [number, number, number] } | null) => void
  toggleNodeVisibility: (id: string) => void
  setHiddenNodeIds: (ids: string[]) => void

  // Transport Actions
  play: () => void
  pause: () => void
  stop: () => void
  seek: (time: number) => void
  setSpeed: (speed: number) => void
  setFixedTimestep: (dt: number) => void
  stepTime: (customDt?: number) => void
  step: (customDt?: number) => void
  setHasPlayableContent: (playable: boolean) => void
}

export const useStore = create<AppState>()(
  persist(
    (set) => ({
      // Initial State
      selectedNodeId: null,
      selectedNodePath: [],
      selectedGroupIds: NO_IDS,
      hoveredNodeId: null,
      hoveredGroupIds: NO_IDS,
      previewNodeId: null,
      previewGroupIds: NO_IDS,
      markedEntityIds: [],
      hiddenNodeIds: [],
      hoverRestMs: (() => {
        try {
          const p = typeof localStorage !== 'undefined' ? localStorage.getItem('3dns:explorer') : null
          if (p) {
            const v = JSON.parse(p)?.state?.hoverRestMs
            if (typeof v === 'number') return v
          }
        } catch {
          // ignore JSON parse error
        }
        return 150
      })(),

      targetBounds: null,
      entityBounds: {},
      hoverSuspended: false,
      linkEntities: true,

      // Core Clock / Transport State
      currentTime: 0,
      speed: 1,
      transportState: 'stopped',
      fixedTimestep: 0.05,
      hasPlayableContent: false,

      // Actions
      setHoverRestMs: (ms) => set({ hoverRestMs: ms }),
      setHoverSuspended: (hoverSuspended) => {
        if (hoverSuspended) clearTimeout(previewTimer)
        if (typeof document !== 'undefined') {
          document.documentElement.toggleAttribute('data-hover-suspended', hoverSuspended)
        }
        set((state) => (state.hoverSuspended === hoverSuspended ? state : { hoverSuspended }))
      },
      setSelectedNodeId: (id, groupIds = NO_IDS) => set(() => {
        if (!id) return { selectedNodeId: null, selectedNodePath: [], selectedGroupIds: NO_IDS }
        const result = findNodeAndPath(hierarchyData, id)
        const canonicalId = result ? result.node.id : id
        const pathIds = result ? result.path.map((n: { id: string }) => n.id) : []
        return {
          selectedNodeId: canonicalId,
          selectedNodePath: pathIds,
          selectedGroupIds: groupIds.length > 0 ? groupIds : NO_IDS
        }
      }),
      setHoveredNodeId: (id, groupIds = NO_IDS) => set((state) => {
        const groups = id ? groupIds : NO_IDS
        if (!id) {
          return state.hoveredNodeId === null && state.hoveredGroupIds === groups ? state : { hoveredNodeId: null, hoveredGroupIds: groups }
        }
        if (state.hoverSuspended) return state
        if (state.hoveredNodeId === id && state.hoveredGroupIds === groups) return state
        const result = findNodeAndPath(hierarchyData, id)
        const resolvedId = result ? result.node.id : id
        return state.hoveredNodeId === resolvedId && state.hoveredGroupIds === groups
          ? state
          : { hoveredNodeId: resolvedId, hoveredGroupIds: groups }
      }),
      setPreviewNodeId: (id, groupIds = NO_IDS) => set((state) => {
        const groups = id ? groupIds : NO_IDS
        return state.previewNodeId === id && state.previewGroupIds === groups ? state : { previewNodeId: id, previewGroupIds: groups }
      }),
      hoverEntity: (id, groupIds) => hoverEntity(id, groupIds),
      setMarkedEntityIds: (ids) => set({ markedEntityIds: ids }),
      setTargetBounds: (bounds) => set({ targetBounds: bounds }),
      setEntityBounds: (sourceId, bounds) => set((state) => {
        const next = { ...state.entityBounds }
        if (bounds) next[sourceId] = bounds
        else delete next[sourceId]
        return { entityBounds: next }
      }),
      toggleNodeVisibility: (id) => set((state) => {
        const newSet = new Set(state.hiddenNodeIds)
        if (newSet.has(id)) newSet.delete(id)
        else newSet.add(id)
        return { hiddenNodeIds: Array.from(newSet) }
      }),
      setHiddenNodeIds: (ids) => set({ hiddenNodeIds: ids }),

      // Transport Actions
      play: () => {
        const { transportState } = useStore.getState()
        if (transportState === 'playing') return
        useStore.setState({ transportState: 'playing' })
        startClockLoop()
      },
      pause: () => {
        const { transportState } = useStore.getState()
        if (transportState !== 'playing') return
        stopClockLoop()
        useStore.setState({ transportState: 'paused' })
      },
      stop: () => {
        stopClockLoop()
        resetSimulation()
        useStore.setState({ transportState: 'stopped', currentTime: 0 })
        tickListeners.forEach((cb) => {
          try {
            cb(0, 0)
          } catch (err) {
            console.error('Error in clock tick listener on stop:', err)
          }
        })
        publishSimSnapshot()
      },
      seek: (time: number) => {
        const clampedTime = Math.max(0, time)
        const { transportState } = useStore.getState()
        const returnState = transportState === 'seeking' ? 'paused' : transportState
        useStore.setState({ transportState: 'seeking', currentTime: clampedTime })
        seekSimulation(clampedTime)
        tickListeners.forEach((cb) => {
          try {
            cb(0, clampedTime)
          } catch (err) {
            console.error('Error in clock tick listener on seek:', err)
          }
        })
        publishSimSnapshot()
        useStore.setState({ transportState: returnState })
      },
      setSpeed: (speed: number) => {
        if (speed > 0) {
          useStore.setState({ speed })
        }
      },
      setFixedTimestep: (dt: number) => {
        if (dt > 0) {
          useStore.setState({ fixedTimestep: dt })
        }
      },
      setHasPlayableContent: (playable: boolean) => {
        useStore.setState({ hasPlayableContent: playable })
      },
      stepTime: (customDt?: number) => {
        const state = useStore.getState()
        if (state.transportState === 'playing') {
          stopClockLoop()
          useStore.setState({ transportState: 'paused' })
        }
        const dt = customDt && customDt > 0 ? customDt : state.fixedTimestep
        const newTime = state.currentTime + dt
        tickListeners.forEach((cb) => {
          try {
            cb(dt, newTime)
          } catch (err) {
            console.error('Error in clock tick listener on stepTime:', err)
          }
        })
        stepListeners.forEach((cb) => {
          try {
            cb()
          } catch (err) {
            console.error('Error in clock step listener on stepTime:', err)
          }
        })
        stepSimulation(dt, newTime)
        useStore.setState({ currentTime: newTime })
        publishSimSnapshot()
      },
      step: (customDt?: number) => {
        useStore.getState().stepTime(customDt)
      }
    }),
    {
      name: '3dns-settings',
      partialize: (state) => ({
        hiddenNodeIds: state.hiddenNodeIds,
        hoverRestMs: state.hoverRestMs,
        linkEntities: state.linkEntities
      })
    }
  )
)

let previewTimer: ReturnType<typeof setTimeout> | undefined

/**
 * Shared hover action across the application.
 * Highlights the entity (plus optional `groupIds`, e.g. a folder's contents) in 3D immediately, and triggers x-ray isolation preview
 * after `hoverRestMs` pointer rest. Once x-ray is already on, retargets smoothly.
 */
export function hoverEntity(id: string | null, groupIds: string[] = NO_IDS) {
  const state = useStore.getState()
  if (id && state.hoverSuspended) return
  state.setHoveredNodeId(id, groupIds)
  clearTimeout(previewTimer)
  if (id && state.previewNodeId !== null) {
    state.setPreviewNodeId(id, groupIds) // X-ray already on: retarget, no off/on
  } else {
    previewTimer = setTimeout(() => {
      useStore.getState().setPreviewNodeId(id, groupIds)
    }, state.hoverRestMs)
  }
}

// ---------------------------------------------------------------------------
// Core Simulation Clock Loop (Fixed Timestep)
// ---------------------------------------------------------------------------

const tickListeners = new Set<TickCallback>()
const stepListeners = new Set<StepCallback>()

/**
 * Subscribe a simulation callback to core fixed-timestep ticks.
 * Callbacks receive (dt, currentTime) on each discrete simulation step.
 */
export function subscribeToTick(cb: TickCallback): () => void {
  tickListeners.add(cb)
  return () => {
    tickListeners.delete(cb)
  }
}

/**
 * Subscribe a callback to manual single-step triggers.
 */
export function subscribeToStep(cb: StepCallback): () => void {
  stepListeners.add(cb)
  return () => {
    stepListeners.delete(cb)
  }
}

let clockRafId: number | null = null
let lastWallTime = 0
let clockAccumulator = 0
let snapshotAccumulator = 0

function runClockLoop(now: number) {
  if (lastWallTime === 0) lastWallTime = now
  const dtWall = (now - lastWallTime) / 1000
  lastWallTime = now

  const state = useStore.getState()
  if (state.transportState !== 'playing') {
    clockRafId = null
    lastWallTime = 0
    clockAccumulator = 0
    snapshotAccumulator = 0
    return
  }

  // Cap delta to prevent spiral of death if tab was unfocused
  const clampedWallDt = Math.min(Math.max(0, dtWall), 0.2)
  const speed = Math.max(0, state.speed)
  clockAccumulator += clampedWallDt * speed

  const baseDt = state.fixedTimestep > 0 ? state.fixedTimestep : 0.05
  // When running at high time-lapse speeds (> 10x), scale stepping dt to avoid freezing the thread
  const fixedDt = speed > 10 ? Math.max(baseDt, (clampedWallDt * speed) / 8) : baseDt
  let newTime = state.currentTime
  let ticksRan = 0

  while (clockAccumulator >= fixedDt && ticksRan < 10) {
    newTime += fixedDt
    clockAccumulator -= fixedDt
    ticksRan++

    tickListeners.forEach((cb) => {
      try {
        cb(fixedDt, newTime)
      } catch (err) {
        console.error('Error in clock tick listener:', err)
      }
    })

    stepSimulation(fixedDt, newTime)
  }

  // Drop excess accumulator if running too many ticks
  if (ticksRan >= 10) {
    clockAccumulator = 0
  }

  if (ticksRan > 0) {
    useStore.setState({ currentTime: newTime })
  }

  // Publish simulation snapshot at ~10 Hz to keep UI fresh without thrashing
  snapshotAccumulator += clampedWallDt
  if (snapshotAccumulator >= 0.1) {
    snapshotAccumulator = 0
    publishSimSnapshot()
  }

  clockRafId = requestAnimationFrame(runClockLoop)
}

function startClockLoop() {
  if (clockRafId === null && typeof requestAnimationFrame !== 'undefined') {
    lastWallTime = 0
    clockAccumulator = 0
    clockRafId = requestAnimationFrame(runClockLoop)
  }
}

function stopClockLoop() {
  if (clockRafId !== null && typeof cancelAnimationFrame !== 'undefined') {
    cancelAnimationFrame(clockRafId)
    clockRafId = null
  }
  lastWallTime = 0
  clockAccumulator = 0
}
