import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface LayoutState {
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
  showStatusBar: boolean
  activeCanvasId: string
  activeBottomTab: string | null
  /** Transient (not persisted): open entity context menu position and target */
  entityContextMenu: { x: number, y: number, entityId: string } | null
  /** Transient: whether the settings modal is open */
  settingsOpen: boolean
  /** Last viewed settings tab (persisted, so the modal reopens where you left it) */
  settingsTab: string | null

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
  setShowStatusBar: (show: boolean) => void
  setActiveCanvasId: (id: string) => void
  setActiveBottomTab: (tab: string | null) => void
  openEntityContextMenu: (x: number, y: number, entityId: string) => void
  closeEntityContextMenu: () => void
  /** Opens the settings modal, optionally at a specific tab id */
  openSettings: (tabId?: string) => void
  closeSettings: () => void
}

export const useLayoutStore = create<LayoutState>()(
  persist(
    (set) => ({
      leftSidebarTabs: ['explorer', 'connectome', 'circuits'],
      rightSidebarTabs: ['inspector', 'agent'],
      hiddenTabs: [],
      activeLeftTab: 'explorer',
      activeRightTab: 'inspector',
      showLeftActivityBar: true,
      showRightActivityBar: true,
      showLeftSidebar: true,
      showRightSidebar: true,
      showBottomPanel: false,
      showStatusBar: true,
      activeCanvasId: 'anatomy-3d',
      activeBottomTab: null,
      entityContextMenu: null,
      settingsOpen: false,
      settingsTab: null,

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
      setShowStatusBar: (show) => set({ showStatusBar: show }),
      setActiveCanvasId: (id) => set({ activeCanvasId: id }),
      setActiveBottomTab: (tab) => set({ activeBottomTab: tab }),
      openEntityContextMenu: (x, y, entityId) => set({ entityContextMenu: { x, y, entityId } }),
      closeEntityContextMenu: () => set({ entityContextMenu: null }),
      openSettings: (tabId) => set((state) => ({ settingsOpen: true, settingsTab: tabId ?? state.settingsTab })),
      closeSettings: () => set({ settingsOpen: false })
    }),
    {
      name: '3dns:layout',
      version: 2,
      // v1: Settings moved from a sidebar tab into the settings modal
      migrate: (persisted, version) => {
        const state = persisted as Partial<LayoutState>
        if (version < 1) {
          if (state.activeLeftTab === 'settings') state.activeLeftTab = 'explorer'
          if (state.activeRightTab === 'settings') state.activeRightTab = 'inspector'
          state.leftSidebarTabs = state.leftSidebarTabs?.filter(id => id !== 'settings')
          state.rightSidebarTabs = state.rightSidebarTabs?.filter(id => id !== 'settings')
        }
        // v2: the Modules sidebar panel moved into Settings > Modules
        if (version < 2) {
          if (state.activeLeftTab === 'engines') state.activeLeftTab = 'explorer'
          if (state.activeRightTab === 'engines') state.activeRightTab = 'inspector'
          state.leftSidebarTabs = state.leftSidebarTabs?.filter(id => id !== 'engines')
          state.rightSidebarTabs = state.rightSidebarTabs?.filter(id => id !== 'engines')
          state.hiddenTabs = state.hiddenTabs?.filter(id => id !== 'engines')
        }
        return state as LayoutState
      },
      partialize: (state) => ({
        leftSidebarTabs: state.leftSidebarTabs,
        rightSidebarTabs: state.rightSidebarTabs,
        hiddenTabs: state.hiddenTabs,
        activeLeftTab: state.activeLeftTab,
        activeRightTab: state.activeRightTab,
        showLeftActivityBar: state.showLeftActivityBar,
        showRightActivityBar: state.showRightActivityBar,
        showLeftSidebar: state.showLeftSidebar,
        showRightSidebar: state.showRightSidebar,
        showBottomPanel: state.showBottomPanel,
        showStatusBar: state.showStatusBar,
        activeCanvasId: state.activeCanvasId,
        activeBottomTab: state.activeBottomTab,
        settingsTab: state.settingsTab
      })
    }
  )
)
