import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { hierarchyData } from './entityRegistry'
import { findNodeAndPath } from '../utils/treeUtils'
import { useLayoutStore } from './layoutStore'
import { publishSimSnapshot } from './variableRegistry'
import { stepSimulation, seekSimulation, resetSimulation } from './simulationEngine'

export type ChunkMode = 'core' | 'anatomical'
export type ColorMode = 'natural' | 'functional' | 'contrast' | 'simplified' | 'custom'
export type TransportState = 'stopped' | 'playing' | 'paused' | 'seeking'
export type TickCallback = (dt: number, currentTime: number) => void
export type StepCallback = () => void

interface AppState {
  // Knowledge Graph / Selection State
  selectedNodeId: string | null
  selectedNodePath: string[]
  hoveredNodeId: string | null
  /** Entity the user is previewing from a list (not the 3D viewport); drives the view cutaway while nothing is selected */
  previewNodeId: string | null
  /** Multiple entities marked/highlighted simultaneously by an active module (e.g. a circuit) */
  markedEntityIds: string[]
  
  // Model Settings State
  visibleSystems: Record<string, boolean>
  targetBounds: { center: [number, number, number], radius: number } | null
  /** World-space bounding boxes of loaded entity sources (keyed by source id); keeps the camera pivot inside them */
  entityBounds: Record<string, { min: [number, number, number], max: [number, number, number] }>
  colorMode: ColorMode
  customPalette: Record<number, string>
  
  hiddenNodeIds: string[]
  expandedNodeIds: string[]

  editChunkMode: boolean
  chunkVersion: number
  chunkMode: ChunkMode
  hideUnavailable: boolean
  /** How long the pointer rests on an item before the 3D view isolates it in x-ray (ms) */
  hoverRestMs: number
  /** Linked entities (same group key, e.g. left + right copies) select and hover together. See entityLinks.ts */
  linkEntities: boolean

  // Core Clock / Transport State
  currentTime: number
  speed: number
  transportState: TransportState
  fixedTimestep: number
  hasPlayableContent: boolean

  // 3D Viewport Navigation State
  showNavCluster: boolean
  activeNavAction: 'orbit' | 'pan' | 'zoom' | null
  resetViewTrigger: number

  // Actions
  setChunkMode: (mode: ChunkMode) => void
  setHideUnavailable: (hide: boolean) => void
  setHoverRestMs: (ms: number) => void
  bumpChunkVersion: () => void
  toggleNodeExpansion: (id: string) => void
  setExpandedNodeIds: (ids: string[]) => void
  setEditChunkMode: (val: boolean) => void
  setSelectedNodeId: (id: string | null) => void
  setHoveredNodeId: (id: string | null) => void
  setPreviewNodeId: (id: string | null) => void
  hoverEntity: (id: string | null) => void
  setMarkedEntityIds: (ids: string[]) => void
  toggleSystem: (systemId: string, forceValue?: boolean) => void
  setTargetBounds: (bounds: { center: [number, number, number], radius: number } | null) => void
  setEntityBounds: (sourceId: string, bounds: { min: [number, number, number], max: [number, number, number] } | null) => void
  
  toggleNodeVisibility: (id: string) => void
  setHiddenNodeIds: (ids: string[]) => void
  setColorMode: (mode: ColorMode) => void
  setCustomTagColor: (tagId: number, hex: string) => void
  resetCustomPalette: () => void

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

  // 3D Viewport Navigation Actions
  setShowNavCluster: (show: boolean) => void
  setActiveNavAction: (action: 'orbit' | 'pan' | 'zoom' | null) => void
  triggerResetView: () => void
}

export const useStore = create<AppState>()(
  persist(
    (set) => ({
      // Initial State
  selectedNodeId: null,
  selectedNodePath: [],
  hoveredNodeId: null,
  previewNodeId: null,
  markedEntityIds: [],
  
  visibleSystems: {}, // Dynamically populated based on loaded systems. Undefined means 'visible' by default!
  targetBounds: null,
  entityBounds: {},
  colorMode: 'natural',
  customPalette: {},
  
  hiddenNodeIds: [],

  expandedNodeIds: [],

  editChunkMode: false,
  chunkVersion: 0,
  chunkMode: 'core',
  hideUnavailable: false,
  hoverRestMs: (() => {
    try {
      const p = typeof localStorage !== 'undefined' ? localStorage.getItem('3dns:explorer') : null;
      if (p) {
        const v = JSON.parse(p)?.state?.hoverRestMs;
        if (typeof v === 'number') return v;
      }
    } catch {
      // ignore JSON parse error
    }
    return 150;
  })(),
  linkEntities: true,

  // Core Clock / Transport State
  currentTime: 0,
  speed: 1,
  transportState: 'stopped',
  fixedTimestep: 0.05,
  hasPlayableContent: false,

  // 3D Viewport Navigation State
  showNavCluster: true,
  activeNavAction: null,
  resetViewTrigger: 0,

  // Actions
  setChunkMode: (mode) => set({ chunkMode: mode }),
  setHideUnavailable: (hide) => set({ hideUnavailable: hide }),
  setHoverRestMs: (ms) => set({ hoverRestMs: ms }),
  bumpChunkVersion: () => set((state) => ({ chunkVersion: state.chunkVersion + 1 })),
  toggleNodeExpansion: (id) => set((state) => {
    const newSet = new Set(state.expandedNodeIds)
    if (newSet.has(id)) newSet.delete(id)
    else newSet.add(id)
    return { expandedNodeIds: Array.from(newSet) }
  }),
  setExpandedNodeIds: (ids) => set({ expandedNodeIds: ids }),
  setEditChunkMode: (val) => set({ editChunkMode: val }),
  setSelectedNodeId: (id) => set((state) => {
    if (!id) return { selectedNodeId: null, selectedNodePath: [] };
    const result = findNodeAndPath(hierarchyData, id);
    const canonicalId = result ? result.node.id : id;
    const pathIds = result ? result.path.map((n: any) => n.id) : [];

    // Auto-expand all ancestor folders so the selected item is revealed in Explorer
    const newExpanded = new Set(state.expandedNodeIds);
    pathIds.forEach(pid => newExpanded.add(pid));

    // Also auto-open right sidebar / inspector tab in layoutStore
    useLayoutStore.getState().setShowRightSidebar(true);
    useLayoutStore.getState().setActiveRightTab('inspector');

    return { 
      selectedNodeId: canonicalId, 
      selectedNodePath: pathIds,
      expandedNodeIds: Array.from(newExpanded)
    };
  }),
  setHoveredNodeId: (id) => set((state) => {
    if (!id) {
      return state.hoveredNodeId === null ? state : { hoveredNodeId: null };
    }
    if (state.hoveredNodeId === id) return state;
    const result = findNodeAndPath(hierarchyData, id);
    const resolvedId = result ? result.node.id : id;
    return state.hoveredNodeId === resolvedId ? state : { hoveredNodeId: resolvedId };
  }),
  setPreviewNodeId: (id) => set((state) => state.previewNodeId === id ? state : { previewNodeId: id }),
  hoverEntity: (id) => hoverEntity(id),
  setMarkedEntityIds: (ids) => set({ markedEntityIds: ids }),
  toggleSystem: (system, forceValue?: boolean) => set((state) => {
    const nextVisible = forceValue !== undefined ? forceValue : !state.visibleSystems[system];
    let nextHidden = state.hiddenNodeIds;
    if (nextVisible && state.hiddenNodeIds.length > 0) {
      const sysNode = hierarchyData.children.find((s: any) => s.id === system);
      if (sysNode) {
        const sysIds = new Set<string>();
        const gather = (n: any) => { sysIds.add(n.id); n.children?.forEach(gather); };
        gather(sysNode);
        nextHidden = state.hiddenNodeIds.filter(id => !sysIds.has(id));
      }
    }
    return {
      visibleSystems: {
        ...state.visibleSystems,
        [system]: nextVisible
      },
      hiddenNodeIds: nextHidden
    };
  }),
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
  setColorMode: (mode) => set({ colorMode: mode }),
  setCustomTagColor: (tagId, hex) => set((state) => ({
    customPalette: { ...state.customPalette, [tagId]: hex },
    colorMode: 'custom'
  })),
  resetCustomPalette: () => set({ customPalette: {}, colorMode: 'natural' }),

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
  },

  // 3D Viewport Navigation Actions
  setShowNavCluster: (show) => set({ showNavCluster: show }),
  setActiveNavAction: (action) => set({ activeNavAction: action }),
  triggerResetView: () => set((state) => ({ resetViewTrigger: state.resetViewTrigger + 1 }))
}), {
  name: '3dns-settings',
  partialize: (state) => ({ 
    visibleSystems: state.visibleSystems,
    // Explorer eye toggles (mesh ids are stable). A solo's "restore" info isn't kept; Show all resets.
    hiddenNodeIds: state.hiddenNodeIds,
    editChunkMode: state.editChunkMode,
    expandedNodeIds: state.expandedNodeIds,
    chunkMode: state.chunkMode,
    hideUnavailable: state.hideUnavailable,
    hoverRestMs: state.hoverRestMs,
    linkEntities: state.linkEntities,
    colorMode: state.colorMode,
    showNavCluster: state.showNavCluster
  })
}))

let previewTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Shared hover action across the application.
 * Highlights the entity in 3D immediately, and triggers x-ray isolation preview
 * after `hoverRestMs` pointer rest. Once x-ray is already on, retargets smoothly.
 */
export function hoverEntity(id: string | null) {
  const state = useStore.getState();
  state.setHoveredNodeId(id);
  clearTimeout(previewTimer);
  if (id && state.previewNodeId !== null) {
    state.setPreviewNodeId(id); // X-ray already on: retarget, no off/on
  } else {
    previewTimer = setTimeout(() => {
      useStore.getState().setPreviewNodeId(id);
    }, state.hoverRestMs);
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
