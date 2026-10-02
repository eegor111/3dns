import { create } from 'zustand'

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
  hoveredNodeId: string | null
  
  // Model Settings State
  activeGender: Gender
  visibleSystems: VisibleSystems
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

  // Actions
  setSelectedNodeId: (id: string | null) => void
  setHoveredNodeId: (id: string | null) => void
  setActiveGender: (gender: Gender) => void
  toggleSystem: (system: keyof VisibleSystems) => void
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
}

export const useStore = create<AppState>((set) => ({
  // Initial State
  selectedNodeId: null,
  hoveredNodeId: null,
  
  activeGender: 'male', // Default to male as discussed for full rigor
  visibleSystems: {
    nervous: true,      // Eagerly loaded
    skeletal: false,
    muscular: false,
    internal_organs: false,
    cardiovascular: false,
    lymphoid: false,
  },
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

  // Actions
  setSelectedNodeId: (id) => set({ selectedNodeId: id }),
  setHoveredNodeId: (id) => set({ hoveredNodeId: id }),
  setActiveGender: (gender) => set({ activeGender: gender }),
  toggleSystem: (system) => set((state) => ({
    visibleSystems: {
      ...state.visibleSystems,
      [system]: !state.visibleSystems[system]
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
  setShowBottomPanel: (show) => set({ showBottomPanel: show })
}))
