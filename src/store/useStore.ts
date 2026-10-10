import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { hierarchyData } from './entityRegistry'
import { findNodeAndPath } from '../utils/treeUtils'

export type Gender = 'unisex' | 'male' | 'female'

export interface VisibleSystems {
  nervous: boolean
  skeletal: boolean
  muscular: boolean
  internal_organs: boolean
  cardiovascular: boolean
  lymphoid: boolean
}

interface AppState {
  // Knowledge Graph / Selection State
  selectedNodeId: string | null
  selectedNodePath: string[]
  hoveredNodeId: string | null
  
  // Model Settings State
  activeGender: Gender
  visibleSystems: Record<string, boolean>
  targetBounds: { center: [number, number, number], radius: number } | null
  
  leftSidebarTabs: string[]
  rightSidebarTabs: string[]
  hiddenTabs: string[]
  activeLeftTab: string | null
  activeRightTab: string | null
  showLeftActivityBar: boolean
  showRightActivityBar: boolean
  showLeftSidebar: boolean
  showRightSidebar: boolean
  showBottomPanel: boolean
  
  hiddenNodeIds: string[]

  // Actions
  setSelectedNodeId: (id: string | null) => void
  setHoveredNodeId: (id: string | null) => void
  setActiveGender: (gender: Gender) => void
  toggleSystem: (systemId: string, forceValue?: boolean) => void
  setTargetBounds: (bounds: { center: [number, number, number], radius: number } | null) => void
  setLeftSidebarTabs: (tabs: string[]) => void
  setRightSidebarTabs: (tabs: string[]) => void
  setHiddenTabs: (tabs: string[]) => void
  setActiveLeftTab: (tab: string | null) => void
  setActiveRightTab: (tab: string | null) => void
  setShowLeftActivityBar: (show: boolean) => void
  setShowRightActivityBar: (show: boolean) => void
  setShowLeftSidebar: (show: boolean) => void
  setShowRightSidebar: (show: boolean) => void
  setShowBottomPanel: (show: boolean) => void
  
  toggleNodeVisibility: (id: string) => void
  setHiddenNodeIds: (ids: string[]) => void
}

export const useStore = create<AppState>()(
  persist(
    (set) => ({
      // Initial State
  selectedNodeId: null,
  selectedNodePath: [],
  hoveredNodeId: null,
  
  activeGender: 'male', // Default to male as discussed for full rigor
  visibleSystems: {}, // Dynamically populated based on loaded systems. Undefined means 'visible' by default!
  targetBounds: null,
  
  leftSidebarTabs: ['explorer', 'engines'],
  rightSidebarTabs: ['inspector', 'agent'],
  hiddenTabs: [],
  activeLeftTab: 'explorer',
  activeRightTab: 'inspector',
  showLeftActivityBar: true,
  showRightActivityBar: true,
  showLeftSidebar: true,
  showRightSidebar: true,
  showBottomPanel: false,
  
  hiddenNodeIds: (() => {
    const initialHidden: string[] = [];
    const gather = (n: any) => { initialHidden.push(n.id); n.children?.forEach(gather); };
    
    // Hide everything that is NOT the Nervous System by default
    hierarchyData.children.forEach((systemRoot: any) => {
      if (!systemRoot.name.toLowerCase().includes('nervous')) {
        gather(systemRoot);
      }
    });
    
    return initialHidden;
  })(),

  // Actions
  setSelectedNodeId: (id) => set(() => {
    if (!id) return { selectedNodeId: null, selectedNodePath: [] };
    const result = findNodeAndPath(hierarchyData, id);
    return { 
      selectedNodeId: id, 
      selectedNodePath: result ? result.path.map((n: any) => n.id) : [] 
    };
  }),
  setHoveredNodeId: (id) => set({ hoveredNodeId: id }),
  setActiveGender: (gender) => set({ activeGender: gender }),
  toggleSystem: (system, forceValue?: boolean) => set((state) => ({
    visibleSystems: {
      ...state.visibleSystems,
      [system]: forceValue !== undefined ? forceValue : !state.visibleSystems[system]
    }
  })),
  setTargetBounds: (bounds) => set({ targetBounds: bounds }),
  setLeftSidebarTabs: (tabs) => set({ leftSidebarTabs: tabs }),
  setRightSidebarTabs: (tabs) => set({ rightSidebarTabs: tabs }),
  setHiddenTabs: (tabs) => set({ hiddenTabs: tabs }),
  setActiveLeftTab: (tab) => set({ activeLeftTab: tab }),
  setActiveRightTab: (tab) => set({ activeRightTab: tab }),
  setShowLeftActivityBar: (show) => set({ showLeftActivityBar: show }),
  setShowRightActivityBar: (show) => set({ showRightActivityBar: show }),
  setShowLeftSidebar: (show) => set({ showLeftSidebar: show }),
  setShowRightSidebar: (show) => set({ showRightSidebar: show }),
  setShowBottomPanel: (show) => set({ showBottomPanel: show }),
  
  toggleNodeVisibility: (id) => set((state) => {
    const newSet = new Set(state.hiddenNodeIds)
    if (newSet.has(id)) newSet.delete(id)
    else newSet.add(id)
    return { hiddenNodeIds: Array.from(newSet) }
  }),
  setHiddenNodeIds: (ids) => set({ hiddenNodeIds: ids })
}), {
  name: '3dns-settings',
  partialize: (state) => ({ 
    visibleSystems: state.visibleSystems,
    hiddenNodeIds: state.hiddenNodeIds 
  })
}))
