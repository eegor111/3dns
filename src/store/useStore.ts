import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { hierarchyData } from './entityRegistry'
import { findNodeAndPath } from '../utils/treeUtils'
import { useLayoutStore } from './layoutStore'

export type ChunkMode = 'core' | 'anatomical'
export type ColorMode = 'natural' | 'functional' | 'contrast' | 'simplified' | 'custom'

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
  
  // Actions
  setChunkMode: (mode: ChunkMode) => void
  setHideUnavailable: (hide: boolean) => void
  bumpChunkVersion: () => void
  toggleNodeExpansion: (id: string) => void
  setExpandedNodeIds: (ids: string[]) => void
  setEditChunkMode: (val: boolean) => void
  setSelectedNodeId: (id: string | null) => void
  setHoveredNodeId: (id: string | null) => void
  setPreviewNodeId: (id: string | null) => void
  setMarkedEntityIds: (ids: string[]) => void
  toggleSystem: (systemId: string, forceValue?: boolean) => void
  setTargetBounds: (bounds: { center: [number, number, number], radius: number } | null) => void
  setEntityBounds: (sourceId: string, bounds: { min: [number, number, number], max: [number, number, number] } | null) => void
  
  toggleNodeVisibility: (id: string) => void
  setHiddenNodeIds: (ids: string[]) => void
  setColorMode: (mode: ColorMode) => void
  setCustomTagColor: (tagId: number, hex: string) => void
  resetCustomPalette: () => void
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

  // Actions
  setChunkMode: (mode) => set({ chunkMode: mode }),
  setHideUnavailable: (hide) => set({ hideUnavailable: hide }),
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
  resetCustomPalette: () => set({ customPalette: {}, colorMode: 'natural' })
}), {
  name: '3dns-settings',
  partialize: (state) => ({ 
    visibleSystems: state.visibleSystems,
    editChunkMode: state.editChunkMode,
    expandedNodeIds: state.expandedNodeIds,
    chunkMode: state.chunkMode,
    hideUnavailable: state.hideUnavailable,
    colorMode: state.colorMode
  })
}))
