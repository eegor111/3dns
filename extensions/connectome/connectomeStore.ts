import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface ConnectomeNode {
  id: string
  label: string
  enigma_id: string
  index: number
  type: 'cortical' | 'subcortical'
  hemisphere: 'left' | 'right' | 'midline'
  /** First mesh of the region (single-entity hover); see entity_ids */
  mesh_id: string | null
  /** Every mesh that shows the region (connectome_regions.json); older files lack it */
  entity_ids?: string[]
  /** Structure keys the region was mapped to */
  structures?: string[]
  /** How well the meshes cover the region */
  match?: 'exact' | 'approximate' | 'broader' | 'none'
  center: [number, number, number]
  radius: number
}

/** Meshes that show a region (falls back to mesh_id for files made before entity_ids) */
export const nodeEntityIds = (n: ConnectomeNode): string[] =>
  n.entity_ids ?? (n.mesh_id ? [n.mesh_id] : [])

export interface ConnectomeEdge {
  id: string
  source: string
  target: string
  structural_weight: number
  functional_weight: number
  persistence: number
  type: string
}

export interface ConnectomeManifestVariant {
  offset: number
  percentile: number
  cutoff_weight: number
  edge_count: number
  density_pct: number
  is_connected: boolean
  is_optimal: boolean
  file: string
}

export interface ConnectomeManifest {
  title: string
  node_count: number
  matched_3d_meshes: number
  center_percentile: number
  optimal_percentile: number
  percolation_percentile: number
  total_variants: number
  default_file: string
  variants: ConnectomeManifestVariant[]
}

export type StreamerDirection = 'efferent' | 'afferent' | 'bidirectional'
export type CurveMode = 'anatomical_spline' | 'straight'

export interface Neurochemistry {
  primary_transmitter: string
  target_receptor: string
  effector_action: string
  synaptic_target: string
  system_type: 'somatic_motor' | 'somatic_sensory' | 'somatic_mixed' | 'parasympathetic' | 'sympathetic' | 'special_sensory'
  citation: string
}

/** One peripheral nerve path (body_nerve_bundles.json). Not a functional circuit. */
export interface NerveBundle {
  id: string
  name: string
  category: string
  modality?: 'motor' | 'sensory' | 'mixed'
  badge?: string
  direction?: 'efferent' | 'afferent' | 'bidirectional'
  origin: string
  origin_node_id?: string
  terminal: string
  terminal_node_id?: string
  type: string
  hemisphere?: 'left' | 'right' | 'midline'
  color: string
  description: string
  control_points: [number, number, number][]
  neurochemistry?: Neurochemistry
}

export interface ConnectomeState {
  // Data
  manifest: ConnectomeManifest | null
  nodes: ConnectomeNode[]
  edges: ConnectomeEdge[]
  activeEdges: ConnectomeEdge[]
  tractBundleMap: Record<string, [number, number, number][]>
  nerveBundles: NerveBundle[]
  neuromodulationSystems: any[]
  activeNerveBundleId: string | null
  showBodyNerves: boolean
  isLoading: boolean
  isLoaded: boolean
  error: string | null

  // Visualization Controls
  isEnabled: boolean
  density: number // 0 to 99 percentile
  curveMode: CurveMode
  streamerSpeed: number
  streamerDirection: StreamerDirection
  streamerIntensity: number
  nodeScale: number
  showNodes: boolean
  showTracts: boolean
  selectedTractId: string | null

  // Actions
  loadConnectome: () => Promise<void>
  setIsEnabled: (enabled: boolean) => void
  setDensity: (density: number) => void
  setCurveMode: (mode: CurveMode) => void
  setStreamerSpeed: (speed: number) => void
  setStreamerDirection: (dir: StreamerDirection) => void
  setStreamerIntensity: (intensity: number) => void
  setNodeScale: (scale: number) => void
  setShowNodes: (show: boolean) => void
  setShowTracts: (show: boolean) => void
  setSelectedTractId: (id: string | null) => void
  setActiveNerveBundleId: (id: string | null) => void
  setShowBodyNerves: (show: boolean) => void
}

export const useConnectomeStore = create<ConnectomeState>()(persist((set, get) => ({
  manifest: null,
  nodes: [],
  edges: [],
  activeEdges: [],
  tractBundleMap: {},
  nerveBundles: [],
  neuromodulationSystems: [],
  activeNerveBundleId: null,
  showBodyNerves: true,
  isLoading: false,
  isLoaded: false,
  error: null,

  isEnabled: false, // Off on first load; remembered after that (see partialize)
  density: 68.5, // Default to mathematical cost-efficiency peak
  curveMode: 'anatomical_spline',
  streamerSpeed: 1.0,
  streamerDirection: 'efferent',
  streamerIntensity: 1.0,
  nodeScale: 0.35,
  showNodes: true,
  showTracts: true,
  selectedTractId: null,

  loadConnectome: async () => {
    if (get().isLoaded || get().isLoading) return

    set({ isLoading: true, error: null })
    try {
      // 1. Fetch manifest
      const manifestRes = await fetch('/data/connectome/manifest.json')
      if (!manifestRes.ok) throw new Error('Could not load connectome manifest')
      const manifest: ConnectomeManifest = await manifestRes.json()

      // 2. Fetch master graph (which has all nodes and optimal edges with persistence scores)
      const graphRes = await fetch('/data/connectome/variants/connectome_p0.json')
      const fallbackRes = graphRes.ok ? graphRes : await fetch('/data/connectome/connectome_graph.json')
      if (!fallbackRes.ok) throw new Error('Could not load connectome graph')
      const graphData = await fallbackRes.json()

      // 3. Attempt to fetch pre-computed canonical bundle splines (from parse-hcp)
      const tractBundleMap: Record<string, [number, number, number][]> = {}
      try {
        const bundleRes = await fetch('/data/connectome/tract_bundles.json')
        if (bundleRes.ok) {
          const bundleData = await bundleRes.json()
          if (Array.isArray(bundleData.tracts)) {
            bundleData.tracts.forEach((t: any) => {
              if (t.id && Array.isArray(t.control_points)) {
                tractBundleMap[t.id] = t.control_points
              }
            })
          }
        }
      } catch (_) {}

      // 4. Attempt to fetch peripheral body nerve bundles
      let nerveBundles: NerveBundle[] = []
      try {
        const bodyRes = await fetch('/data/connectome/body_nerve_bundles.json')
        if (bodyRes.ok) {
          const bodyData = await bodyRes.json()
          // The file still calls its list "circuits" (written by the pipeline)
          if (Array.isArray(bodyData.circuits)) {
            nerveBundles = bodyData.circuits
          }
        }
      } catch (_) {}

      // 5. Attempt to fetch canonical neuromodulation systems
      let neuromodulationSystems: any[] = []
      try {
        const neuroRes = await fetch('/data/connectome/neuromodulation_systems.json')
        if (neuroRes.ok) {
          const neuroData = await neuroRes.json()
          if (Array.isArray(neuroData.systems)) {
            neuromodulationSystems = neuroData.systems
          }
        }
      } catch (_) {}

      const nodes: ConnectomeNode[] = graphData.nodes || []
      const edges: ConnectomeEdge[] = graphData.edges || []

      const density = manifest.optimal_percentile || 68.5
      const activeEdges = edges.filter(e => e.persistence >= density)

      set({
        manifest,
        nodes,
        edges,
        activeEdges,
        tractBundleMap,
        nerveBundles,
        neuromodulationSystems,
        density,
        isLoading: false,
        isLoaded: true
      })
    } catch (err: any) {
      console.error('Failed to initialize connectome:', err)
      set({ isLoading: false, error: err.message || 'Connectome load error' })
    }
  },

  setDensity: (density: number) => {
    const { edges } = get()
    // Edge is active if its survival persistence exceeds or equals current filter percentile
    const activeEdges = edges.filter(e => e.persistence >= density)
    set({ density, activeEdges })
  },

  setIsEnabled: (isEnabled: boolean) => set({ isEnabled }),
  setCurveMode: (curveMode: CurveMode) => set({ curveMode }),
  setStreamerSpeed: (streamerSpeed: number) => set({ streamerSpeed }),
  setStreamerDirection: (streamerDirection: StreamerDirection) => set({ streamerDirection }),
  setStreamerIntensity: (streamerIntensity: number) => set({ streamerIntensity }),
  setNodeScale: (nodeScale: number) => set({ nodeScale }),
  setShowNodes: (showNodes: boolean) => set({ showNodes }),
  setShowTracts: (showTracts: boolean) => set({ showTracts }),
  setSelectedTractId: (selectedTractId: string | null) => set({ selectedTractId }),
  setActiveNerveBundleId: (activeNerveBundleId: string | null) => set({ activeNerveBundleId }),
  setShowBodyNerves: (showBodyNerves: boolean) => set({ showBodyNerves })
}), {
  name: '3dns:connectome',
  // Only the display switches and how the connectome is drawn persist; loaded data and exploration state do not
  partialize: (s) => ({
    isEnabled: s.isEnabled,
    showNodes: s.showNodes,
    showTracts: s.showTracts,
    showBodyNerves: s.showBodyNerves,
    curveMode: s.curveMode,
    streamerSpeed: s.streamerSpeed,
    streamerIntensity: s.streamerIntensity,
    nodeScale: s.nodeScale
  })
}))
