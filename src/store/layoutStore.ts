import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useExtensionStore } from './extensionStore'

export interface PanelRefEntry {
  ref: string
  nonce: number
}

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
  secondaryCanvasId: string
  canvasSplitMode: 'single' | 'horizontal' | 'vertical'
  activeBottomTab: string | null
  /** IDs of inspector cards currently collapsed (persisted) */
  collapsedCardIds: string[]
  /** Transient (not persisted): open entity context menu position and target */
  entityContextMenu: { x: number, y: number, entityId: string } | null
  /** Transient (not persisted): latest opaque ref opened in a panel via openPanel(panelId, ref) */
  panelRefs: Record<string, PanelRefEntry>
  /** Transient: whether the settings page is open */
  settingsOpen: boolean
  /** Last viewed settings tab (persisted, so the page reopens where you left it) */
  settingsTab: string | null
  /** Transient: whether the docs page is open */
  docsOpen: boolean
  /** Last viewed docs page: 'credits' | 'bundle/<name>/<page>' (persisted) */
  docsPath: string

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
  setSecondaryCanvasId: (id: string) => void
  setCanvasSplitMode: (mode: 'single' | 'horizontal' | 'vertical') => void
  swapCanvases: () => void
  setActiveBottomTab: (tab: string | null) => void
  toggleCardCollapsed: (cardId: string) => void
  /** Opens a destination target (canvas, sidebar panel, or bottom panel) */
  openDestination: (targetId: string) => void
  /** Opens a panel at an opaque extension-owned ref (e.g. a section id or anchor) */
  openPanel: (panelId: string, ref: string) => void
  openEntityContextMenu: (x: number, y: number, entityId: string) => void
  closeEntityContextMenu: () => void
  /** Opens the settings page, optionally at a specific tab id */
  openSettings: (tabId?: string) => void
  closeSettings: () => void
  /** Opens the docs page, optionally at a path ('credits', 'bundle/yeo/methods') */
  openDocs: (path?: string) => void
  closeDocs: () => void
}

export const useLayoutStore = create<LayoutState>()(
  persist(
    (set, get) => ({
      leftSidebarTabs: ['explorer', 'connectome'],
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
      secondaryCanvasId: 'anatomy-3d',
      canvasSplitMode: 'single',
      activeBottomTab: null,
      collapsedCardIds: [],
      entityContextMenu: null,
      panelRefs: {},
      settingsOpen: false,
      settingsTab: null,
      docsOpen: false,
      docsPath: 'credits',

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
      setSecondaryCanvasId: (id) => set({ secondaryCanvasId: id }),
      setCanvasSplitMode: (mode) => set({ canvasSplitMode: mode }),
      swapCanvases: () => set((state) => ({
        activeCanvasId: state.secondaryCanvasId,
        secondaryCanvasId: state.activeCanvasId
      })),
      setActiveBottomTab: (tab) => set({ activeBottomTab: tab }),
      toggleCardCollapsed: (cardId) => set((state) => {
        const setIds = new Set(state.collapsedCardIds);
        if (setIds.has(cardId)) setIds.delete(cardId);
        else setIds.add(cardId);
        return { collapsedCardIds: Array.from(setIds) };
      }),
      openDestination: (targetId) => {
        const extensions = Object.values(useExtensionStore.getState().registeredExtensions);
        const isCanvas = targetId === 'anatomy-3d' || extensions.some(ext => ext.canvases?.some(c => c.id === targetId));
        if (isCanvas) {
          if (get().canvasSplitMode !== 'single') {
            if (get().activeCanvasId === targetId) {
              return;
            }
            set({ secondaryCanvasId: targetId });
          } else {
            set({ activeCanvasId: targetId });
          }
          return;
        }
        const panel = extensions.flatMap(ext => ext.sidebarPanels || []).find(p => p.id === targetId);
        const isLeft = panel ? panel.defaultPosition === 'left' : get().leftSidebarTabs.includes(targetId);
        if (isLeft) {
          set({ activeLeftTab: targetId, showLeftSidebar: true });
          return;
        }
        const isRight = panel ? panel.defaultPosition === 'right' : get().rightSidebarTabs.includes(targetId);
        if (isRight) {
          set({ activeRightTab: targetId, showRightSidebar: true });
          return;
        }
        const isBottom = extensions.some(ext => (ext.bottomPanels || []).some(b => typeof b === 'object' && b.id === targetId));
        if (isBottom) {
          set({ activeBottomTab: targetId, showBottomPanel: true });
          return;
        }
        if (get().leftSidebarTabs.includes(targetId)) {
          set({ activeLeftTab: targetId, showLeftSidebar: true });
        } else {
          set({ activeRightTab: targetId, showRightSidebar: true });
        }
      },
      openPanel: (panelId, ref) => {
        set((state) => ({
          panelRefs: {
            ...state.panelRefs,
            [panelId]: {
              ref,
              nonce: (state.panelRefs[panelId]?.nonce ?? 0) + 1
            }
          }
        }));
        get().openDestination(panelId);
      },
      openEntityContextMenu: (x, y, entityId) => set({ entityContextMenu: { x, y, entityId } }),
      closeEntityContextMenu: () => set({ entityContextMenu: null }),
      // Settings and Docs are full-window pages: opening one closes the other
      openSettings: (tabId) => set((state) => ({ settingsOpen: true, docsOpen: false, settingsTab: tabId ?? state.settingsTab })),
      closeSettings: () => set({ settingsOpen: false }),
      openDocs: (path) => set((state) => ({ docsOpen: true, settingsOpen: false, docsPath: path ?? state.docsPath })),
      closeDocs: () => set({ docsOpen: false })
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
        secondaryCanvasId: state.secondaryCanvasId,
        canvasSplitMode: state.canvasSplitMode,
        activeBottomTab: state.activeBottomTab,
        collapsedCardIds: state.collapsedCardIds,
        settingsTab: state.settingsTab,
        docsPath: state.docsPath
      })
    }
  )
)
