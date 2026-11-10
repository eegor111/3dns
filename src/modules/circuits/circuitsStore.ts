import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useStore, subscribeToTick, subscribeToStep } from '../../store/useStore'
import { useTopicRegistry } from '../../store/topicRegistry'
import type { TopicTag, TopicTaggedSource, TopicHighlightedEntity } from '../../types/topic'

export type EvidenceGrade = 'high' | 'moderate' | 'low' | 'very_low' | 'ungraded'
export type EvidenceModel = 'human' | 'animal_homology' | 'mixed'
export type NodeRole = 'variable' | 'sensor' | 'afferent' | 'integrator' | 'relay' | 'efferent' | 'effector'
export type NodePresence = 'mesh' | 'marker' | 'schematic'
export type NodeDeltaState = 'up' | 'down' | 'restored' | 'baseline'

export interface CircuitNode {
  id: string
  label: string
  latinLabel?: string
  shortLabel?: string
  role: NodeRole
  presence: NodePresence
  entityIds?: string[]
  hostEntityIds?: string[]
  markerPositions?: [number, number, number][]
  markerNote?: string
  position2D: { x: number; y: number }
  description?: string
}

export interface StepEvidence {
  grade: EvidenceGrade
  model: EvidenceModel
  basis: string
}

export interface CircuitStep {
  id: string
  from: string
  to: string
  sign: '+' | '-'
  speed: 'ms' | 's' | 'min' | 'h'
  speedDetail?: string
  channel: 'nerve' | 'blood' | 'mechanical' | 'hemodynamic'
  transmitter?: string
  receptor?: string
  statement: string
  connection: StepEvidence
  association: StepEvidence
  construct: { grade: EvidenceGrade; basis: string } | null
  justification?: string
  sources: string[]
  reviewed_by?: string[]
}

export interface CircuitSource extends TopicTaggedSource {
  id: string
  title: string
  authors: string
  year: number
  kind: 'textbook' | 'clinical_review' | 'primary_research' | 'review_article'
  url?: string
  license?: string
  excerpt?: string
  topics?: (TopicTag | string)[]
  topicIds?: { wikidata?: string; mesh?: string }
}

export interface DisturbanceTick {
  label: string
  timeLabel?: string
  description: string
  activeNodeIds: string[]
  activeStepIds: string[]
  nodeStates: Record<string, NodeDeltaState>
}

export interface CircuitDisturbance {
  id: string
  label: string
  description: string
  initialNodeId: string
  delta: 'up' | 'down'
  ticks: DisturbanceTick[]
}

export interface CircuitData {
  id: string
  name: string
  kind: 'loop' | 'chain'
  controlledVariable?: string
  setPoint?: string
  summary: string
  topics?: (TopicTag | string)[]
  topicIds?: {
    wikidata?: string
    mesh?: string
    [authority: string]: string | undefined
  }
  disturbances?: CircuitDisturbance[]
  nodes: CircuitNode[]
  steps: CircuitStep[]
  sources: Record<string, CircuitSource>
}

export interface CircuitsState {
  circuit: CircuitData | null
  isLoading: boolean
  isLoaded: boolean
  error: string | null

  // Master switch: when off, nothing is drawn or highlighted in 3D
  isEnabled: boolean

  // Active circuit & selection state
  isCircuitHighlighted: boolean
  selectedCircuitNodeId: string | null
  selectedCircuitStepId: string | null
  show3DMarkers: boolean
  showMarkerLabels: boolean

  // Stepping / Disturbance simulation state
  activeDisturbanceId: string | null
  currentTickIndex: number | null // null = resting (not stepping)
  isPlaying: boolean

  // Actions
  loadBaroreflex: () => Promise<void>
  setIsEnabled: (enabled: boolean) => void
  setCircuitHighlighted: (active: boolean) => void
  selectCircuitNode: (nodeId: string | null) => void
  selectCircuitStep: (stepId: string | null) => void
  setShow3DMarkers: (show: boolean) => void
  setShowMarkerLabels: (show: boolean) => void
  startDisturbance: (disturbanceId: string) => void
  stopDisturbance: () => void
  setTickIndex: (index: number | null) => void
  nextTick: () => void
  prevTick: () => void
  setIsPlaying: (playing: boolean) => void
  sync3DHighlights: () => void
  clearAll: () => void
}

/** Collect all 3D atlas entity IDs (meshes + marker host meshes) for a set of circuit nodes */
function collectEntityIdsForNodes(nodes: CircuitNode[]): string[] {
  const set = new Set<string>()
  for (const n of nodes) {
    if (n.entityIds) {
      for (const id of n.entityIds) set.add(id)
    }
    if (n.hostEntityIds) {
      for (const id of n.hostEntityIds) set.add(id)
    }
  }
  return Array.from(set)
}

export const useCircuitsStore = create<CircuitsState>()(persist((set, get) => ({
  circuit: null,
  isLoading: false,
  isLoaded: false,
  error: null,

  isEnabled: false, // Off on first load; remembered after that (see partialize)

  isCircuitHighlighted: true,
  selectedCircuitNodeId: null,
  selectedCircuitStepId: null,
  show3DMarkers: true,
  showMarkerLabels: true,

  activeDisturbanceId: null,
  currentTickIndex: null,
  isPlaying: false,

  loadBaroreflex: async () => {
    if (get().isLoaded || get().isLoading) return
    set({ isLoading: true, error: null })
    try {
      const res = await fetch('/data/circuits/baroreflex.json')
      if (!res.ok) throw new Error('Could not load baroreflex.json')
      const data: CircuitData = await res.json()
      set({
        circuit: data,
        activeDisturbanceId: data.disturbances?.[0]?.id ?? null,
        isLoading: false,
        isLoaded: true
      })
      if (data.sources) {
        useTopicRegistry.getState().registerSources(Object.values(data.sources), 'circuits')
      }

      // Register circuit topic definition into blackboard
      const primaryTopicId = (data.topics?.[0] as string | undefined) || 'wikidata:Q808725'
      useTopicRegistry.getState().registerTopic(
        {
          id: primaryTopicId,
          label: data.name || 'Baroreflex',
          aliases: ['baroreflex', 'baroreceptor reflex', 'arterial baroreflex', 'blood pressure reflex'],
          description: data.summary,
          topicIds: data.topicIds
        },
        'circuits'
      )

      // Build topic entity associations with "why highlighted" rationale and source citations
      if (data.nodes && data.nodes.length > 0) {
        const associations: TopicHighlightedEntity[] = []
        for (const node of data.nodes) {
          const entityIds = [...(node.entityIds || []), ...(node.hostEntityIds || [])]
          if (entityIds.length === 0) continue

          const stepSources = new Set<string>()
          if (data.steps) {
            for (const step of data.steps) {
              if (step.from === node.id || step.to === node.id) {
                step.sources?.forEach(s => stepSources.add(s))
              }
            }
          }
          const sourceIdList =
            stepSources.size > 0 ? Array.from(stepSources) : Object.keys(data.sources || {})
          const sourceTitles = sourceIdList
            .map(sId => data.sources[sId]?.title)
            .filter(Boolean) as string[]

          for (const entityId of entityIds) {
            associations.push({
              entityId,
              entityName: node.label,
              role: node.role,
              why: node.description || `${node.label} (${node.role}) in ${data.name}`,
              sources: sourceIdList,
              sourceTitles
            })
          }
        }

        if (associations.length > 0) {
          useTopicRegistry.getState().registerEntityAssociations(primaryTopicId, associations, 'circuits')
          if (data.topics) {
            for (const t of data.topics) {
              if (t !== primaryTopicId) {
                useTopicRegistry.getState().registerEntityAssociations(t, associations, 'circuits')
              }
            }
          }
        }
      }

      useStore.getState().setHasPlayableContent(true)
      get().sync3DHighlights()
    } catch (err: unknown) {
      console.error('Failed to load circuit:', err)
      const msg = err instanceof Error ? err.message : 'Circuit load error'
      set({ isLoading: false, error: msg })
    }
  },

  setIsEnabled: (enabled) => {
    set({ isEnabled: enabled })
    get().sync3DHighlights()
  },

  setCircuitHighlighted: (active) => {
    set({ isCircuitHighlighted: active })
    get().sync3DHighlights()
  },

  selectCircuitNode: (nodeId) => {
    set({
      selectedCircuitNodeId: nodeId,
      selectedCircuitStepId: nodeId ? null : get().selectedCircuitStepId
    })
    get().sync3DHighlights()
  },

  selectCircuitStep: (stepId) => {
    set({
      selectedCircuitStepId: stepId,
      selectedCircuitNodeId: stepId ? null : get().selectedCircuitNodeId
    })
    get().sync3DHighlights()
  },

  setShow3DMarkers: (show) => set({ show3DMarkers: show }),
  setShowMarkerLabels: (show) => set({ showMarkerLabels: show }),

  startDisturbance: (disturbanceId) => {
    useStore.getState().stop()
    stepAccumulator = 0
    set({
      activeDisturbanceId: disturbanceId,
      currentTickIndex: 0,
      isPlaying: false
    })
    get().sync3DHighlights()
  },

  stopDisturbance: () => {
    useStore.getState().stop()
    stepAccumulator = 0
    set({
      currentTickIndex: null,
      isPlaying: false
    })
    get().sync3DHighlights()
  },

  setTickIndex: (index) => {
    stepAccumulator = 0
    set({ currentTickIndex: index })
    get().sync3DHighlights()
  },

  nextTick: () => {
    const { circuit, activeDisturbanceId, currentTickIndex } = get()
    if (!circuit || !activeDisturbanceId) return
    const dist = circuit.disturbances?.find(d => d.id === activeDisturbanceId)
    if (!dist || dist.ticks.length === 0) return

    if (currentTickIndex === null) {
      set({ currentTickIndex: 0 })
    } else if (currentTickIndex < dist.ticks.length - 1) {
      set({ currentTickIndex: currentTickIndex + 1 })
    } else {
      stepAccumulator = 0
      set({ isPlaying: false })
      useStore.getState().pause()
    }
    get().sync3DHighlights()
  },

  prevTick: () => {
    const { currentTickIndex } = get()
    stepAccumulator = 0
    if (currentTickIndex === null) return
    if (currentTickIndex > 0) {
      set({ currentTickIndex: currentTickIndex - 1 })
    } else {
      set({ currentTickIndex: null, isPlaying: false })
      useStore.getState().stop()
    }
    get().sync3DHighlights()
  },

  setIsPlaying: (playing) => {
    const { currentTickIndex, circuit, activeDisturbanceId } = get()
    stepAccumulator = 0
    if (playing) {
      if (currentTickIndex === null) {
        const firstId = activeDisturbanceId || circuit?.disturbances?.[0]?.id || null
        set({ activeDisturbanceId: firstId, currentTickIndex: 0, isPlaying: true })
      } else {
        set({ isPlaying: true })
      }
      useStore.getState().play()
    } else {
      set({ isPlaying: false })
      useStore.getState().pause()
    }
    get().sync3DHighlights()
  },

  sync3DHighlights: () => {
    const {
      circuit,
      isEnabled,
      isCircuitHighlighted,
      selectedCircuitNodeId,
      selectedCircuitStepId,
      activeDisturbanceId,
      currentTickIndex
    } = get()

    if (!circuit || !isEnabled || !isCircuitHighlighted) {
      useStore.getState().setMarkedEntityIds([])
      return
    }

    // 1. If a disturbance tick is active, mark only the nodes active in that tick
    if (currentTickIndex !== null && activeDisturbanceId) {
      const dist = circuit.disturbances?.find(d => d.id === activeDisturbanceId)
      const tick = dist?.ticks[currentTickIndex]
      if (tick) {
        const activeNodes = circuit.nodes.filter(n => tick.activeNodeIds.includes(n.id))
        useStore.getState().setMarkedEntityIds(collectEntityIdsForNodes(activeNodes))
        return
      }
    }

    // 2. If a specific step is selected, mark its 'from' and 'to' nodes
    if (selectedCircuitStepId) {
      const step = circuit.steps.find(s => s.id === selectedCircuitStepId)
      if (step) {
        const stepNodes = circuit.nodes.filter(n => n.id === step.from || n.id === step.to)
        useStore.getState().setMarkedEntityIds(collectEntityIdsForNodes(stepNodes))
        return
      }
    }

    // 3. If a specific circuit node is selected, mark its entities
    if (selectedCircuitNodeId) {
      const node = circuit.nodes.find(n => n.id === selectedCircuitNodeId)
      if (node) {
        useStore.getState().setMarkedEntityIds(collectEntityIdsForNodes([node]))
        return
      }
    }

    // 4. Default: mark all 3D entities belonging to the circuit
    useStore.getState().setMarkedEntityIds(collectEntityIdsForNodes(circuit.nodes))
  },

  clearAll: () => {
    useStore.getState().stop()
    stepAccumulator = 0
    set({
      isPlaying: false,
      currentTickIndex: null,
      selectedCircuitNodeId: null,
      selectedCircuitStepId: null
    })
    useStore.getState().setMarkedEntityIds([])
  }
}), {
  name: '3dns:circuits',
  // Only the display switches persist; loaded data, selection and stepping state do not
  partialize: (s) => ({
    isEnabled: s.isEnabled,
    isCircuitHighlighted: s.isCircuitHighlighted,
    show3DMarkers: s.show3DMarkers,
    showMarkerLabels: s.showMarkerLabels
  })
}))

let stepAccumulator = 0
const STEP_PACING_SECONDS = 2.4 // 2.4 seconds of simulation time per step (matches original pacing)

// Step circuit disturbances via the core clock
subscribeToTick((dt) => {
  const { circuit, activeDisturbanceId, currentTickIndex, nextTick } = useCircuitsStore.getState()
  if (!circuit || !activeDisturbanceId || currentTickIndex === null) {
    stepAccumulator = 0
    return
  }

  // Only step if core clock is playing
  if (useStore.getState().transportState !== 'playing') {
    return
  }

  stepAccumulator += dt
  if (stepAccumulator >= STEP_PACING_SECONDS) {
    stepAccumulator -= STEP_PACING_SECONDS
    nextTick()
  }
})

// Keep circuits isPlaying in sync with core transportState changes
useStore.subscribe((state, prevState) => {
  if (state.transportState !== prevState.transportState) {
    const isPlaying = state.transportState === 'playing'
    if (useCircuitsStore.getState().isPlaying !== isPlaying) {
      useCircuitsStore.setState({ isPlaying })
    }

    if (isPlaying) {
      const cState = useCircuitsStore.getState()
      if (!cState.isLoaded && !cState.isLoading) {
        cState.loadBaroreflex().then(() => {
          const updated = useCircuitsStore.getState()
          if (updated.circuit?.disturbances?.length) {
            const firstId = updated.activeDisturbanceId || updated.circuit.disturbances[0].id
            useCircuitsStore.setState({ activeDisturbanceId: firstId, currentTickIndex: 0 })
            updated.sync3DHighlights()
          }
        })
      } else if (cState.currentTickIndex === null && cState.circuit?.disturbances?.length) {
        const firstId = cState.activeDisturbanceId || cState.circuit.disturbances[0].id
        useCircuitsStore.setState({ activeDisturbanceId: firstId, currentTickIndex: 0 })
        cState.sync3DHighlights()
      }
    } else if (state.transportState === 'stopped') {
      stepAccumulator = 0
      useCircuitsStore.setState({ currentTickIndex: null, isPlaying: false })
      useCircuitsStore.getState().sync3DHighlights()
    }
  }
})

// Support single stepping from core clock
subscribeToStep(() => {
  const cState = useCircuitsStore.getState()
  if (!cState.isLoaded && !cState.isLoading) {
    cState.loadBaroreflex().then(() => {
      const updated = useCircuitsStore.getState()
      if (updated.circuit?.disturbances?.length) {
        const firstId = updated.activeDisturbanceId || updated.circuit.disturbances[0].id
        useCircuitsStore.setState({ activeDisturbanceId: firstId, currentTickIndex: 0 })
        updated.sync3DHighlights()
      }
    })
    return
  }

  if (cState.circuit?.disturbances?.length) {
    if (cState.currentTickIndex === null) {
      const firstId = cState.activeDisturbanceId || cState.circuit.disturbances[0].id
      useCircuitsStore.setState({ activeDisturbanceId: firstId, currentTickIndex: 0 })
      cState.sync3DHighlights()
    } else {
      cState.nextTick()
    }
  }
})
