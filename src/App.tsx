import React, { useState, useEffect, useMemo, useRef } from 'react'
import { SquareTerminal as TerminalSquare, Settings, Layout, Check, Library } from 'lucide-react'
import { Panel, Group as PanelGroup, Separator as PanelResizeHandle, useDefaultLayout } from 'react-resizable-panels'
import { useShallow } from 'zustand/react/shallow'
import { useStore } from './store/useStore'
import { useLayoutStore } from './store/layoutStore'
import { useActiveExtensions } from './store/extensionStore'
import type { ExtensionCanvas, IconComponent } from './types/engine'
import { EntityContextMenu } from './components/EntityContextMenu'
import { SettingsPage } from './components/settings/SettingsPage'
import { DocsPage } from './components/docs/DocsPage'
import { PrototypeNoticeModal } from './components/PrototypeNoticeModal'
import { PanelErrorBoundary } from './components/PanelErrorBoundary'
import { StatusBar } from './components/StatusBar'
import { LoadingTasks } from './components/LoadingTasks'
import { TransportBar } from './components/TransportBar'
import { TopicCanvasBadge } from './components/TopicSearch'
import { GlobalSearch } from './components/GlobalSearch'
import { explorerPanel } from './components/explorer'
import { inspectorPanel } from './components/inspector'

const CORE_WORKBENCH_PANELS = [explorerPanel, inspectorPanel]

const VSToggleIcon = ({ active, type }: { active: boolean, type: 'left' | 'bottom' | 'right' }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
    <path fillRule="evenodd" clipRule="evenodd" d="M2 3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V3zm1 0v10h10V3H3z" />
    {type === 'left' && (active ? <rect x="3" y="3" width="4" height="10" /> : <rect x="6" y="3" width="1" height="10" />)}
    {type === 'bottom' && (active ? <rect x="3" y="9" width="10" height="4" /> : <rect x="3" y="9" width="10" height="1" />)}
    {type === 'right' && (active ? <rect x="9" y="3" width="4" height="10" /> : <rect x="9" y="3" width="1" height="10" />)}
  </svg>
)

export default function App() {
  const [contextMenu, setContextMenu] = useState<{ x: number, y: number, side: 'left' | 'right' } | null>(null)

  useEffect(() => {
    const handleSettingsShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault()
        useLayoutStore.getState().openSettings()
      }
    }
    window.addEventListener('keydown', handleSettingsShortcut)
    return () => window.removeEventListener('keydown', handleSettingsShortcut)
  }, [])

  useEffect(() => {
    const handleClickOutside = () => {
      setContextMenu(null)
    }
    window.addEventListener('click', handleClickOutside)
    return () => window.removeEventListener('click', handleClickOutside)
  }, [])

  // Dedicated Layout Zustand Store - isolated from high-frequency hover/selection events
  const {
    leftSidebarTabs,
    rightSidebarTabs,
    activeLeftTab,
    activeRightTab,
    setActiveLeftTab,
    setActiveRightTab,
    setLeftSidebarTabs,
    setRightSidebarTabs,
    hiddenTabs,
    setHiddenTabs,
    showLeftActivityBar,
    showRightActivityBar,
    showLeftSidebar,
    showRightSidebar,
    showBottomPanel,
    revealSelectionPanelOnSelect,
    setShowLeftSidebar,
    setShowRightSidebar,
    setShowBottomPanel,
    activeCanvasId,
    activeBottomTab,
    setActiveBottomTab
  } = useLayoutStore(useShallow(state => ({
    leftSidebarTabs: state.leftSidebarTabs,
    rightSidebarTabs: state.rightSidebarTabs,
    activeLeftTab: state.activeLeftTab,
    activeRightTab: state.activeRightTab,
    setActiveLeftTab: state.setActiveLeftTab,
    setActiveRightTab: state.setActiveRightTab,
    setLeftSidebarTabs: state.setLeftSidebarTabs,
    setRightSidebarTabs: state.setRightSidebarTabs,
    hiddenTabs: state.hiddenTabs,
    setHiddenTabs: state.setHiddenTabs,
    showLeftActivityBar: state.showLeftActivityBar,
    showRightActivityBar: state.showRightActivityBar,
    showLeftSidebar: state.showLeftSidebar,
    showRightSidebar: state.showRightSidebar,
    showBottomPanel: state.showBottomPanel,
    revealSelectionPanelOnSelect: state.revealSelectionPanelOnSelect,
    setShowLeftSidebar: state.setShowLeftSidebar,
    setShowRightSidebar: state.setShowRightSidebar,
    setShowBottomPanel: state.setShowBottomPanel,
    activeCanvasId: state.activeCanvasId,
    activeBottomTab: state.activeBottomTab,
    setActiveBottomTab: state.setActiveBottomTab
  })))

  const activeExtensions = useActiveExtensions()

  // Build available sidebar panels: Core workbench hosts (Explorer, Inspector) + active extensions
  const { availablePanels, visibleLeftTabs, visibleRightTabs } = useMemo(() => {
    const panels: Record<string, { icon: IconComponent, label: string, component: React.FC }> = {}
    const leftTabs = leftSidebarTabs.filter(id => !hiddenTabs.includes(id))
    const rightTabs = rightSidebarTabs.filter(id => !hiddenTabs.includes(id))
    const panelMeta: Record<string, { pinned?: boolean; order?: number }> = {}

    const registerPanel = (panel: typeof explorerPanel) => {
      panels[panel.id] = { icon: panel.icon, label: panel.label, component: panel.component }
      panelMeta[panel.id] = { pinned: panel.pinned, order: panel.order }
      if (!hiddenTabs.includes(panel.id) && !leftTabs.includes(panel.id) && !rightTabs.includes(panel.id)) {
        if (panel.defaultPosition === 'left') {
          leftTabs.push(panel.id)
        } else if (panel.defaultPosition === 'right') {
          rightTabs.push(panel.id)
        }
      }
    }

    CORE_WORKBENCH_PANELS.forEach(registerPanel)

    activeExtensions.forEach(extension => {
      extension.sidebarPanels?.forEach(registerPanel)
    })

    // Enforce sort order from extension metadata: pinned panels first, then order, then alphabetical
    const sortTabs = (a: string, b: string) => {
      const metaA = panelMeta[a]
      const metaB = panelMeta[b]
      const pinnedA = metaA?.pinned ?? false
      const pinnedB = metaB?.pinned ?? false
      if (pinnedA !== pinnedB) return pinnedA ? -1 : 1

      const orderA = metaA?.order ?? 999
      const orderB = metaB?.order ?? 999
      if (orderA !== orderB) return orderA - orderB

      return a.localeCompare(b)
    }

    leftTabs.sort(sortTabs)
    rightTabs.sort(sortTabs)

    return {
      availablePanels: panels,
      visibleLeftTabs: leftTabs.filter(id => Boolean(panels[id])),
      visibleRightTabs: rightTabs.filter(id => Boolean(panels[id]))
    }
  }, [activeExtensions, leftSidebarTabs, rightSidebarTabs, hiddenTabs])

  // Reveal the top (pinned) right-side detail panel when a new item is selected
  const selectedNodeId = useStore(state => state.selectedNodeId)
  const prevSelectedRef = useRef<string | null>(selectedNodeId)
  useEffect(() => {
    const prev = prevSelectedRef.current
    prevSelectedRef.current = selectedNodeId
    if (!selectedNodeId || selectedNodeId === prev || !revealSelectionPanelOnSelect) return
    const firstRightTab = visibleRightTabs[0]
    if (firstRightTab) {
      setShowRightSidebar(true)
      setActiveRightTab(firstRightTab)
    }
  }, [selectedNodeId, revealSelectionPanelOnSelect, visibleRightTabs, setShowRightSidebar, setActiveRightTab])

  const effectiveLeftTab = activeLeftTab && availablePanels[activeLeftTab] ? activeLeftTab : (visibleLeftTabs[0] ?? null)
  const effectiveRightTab = activeRightTab && availablePanels[activeRightTab] ? activeRightTab : (visibleRightTabs[0] ?? null)

  // Persisted panel sizes. The id lists must match the Panels actually rendered below,
  // so each combination of open/closed panels keeps its own remembered layout.
  const leftPanelShown = Boolean(showLeftSidebar && effectiveLeftTab && availablePanels[effectiveLeftTab])
  const rightPanelShown = Boolean(showRightSidebar && effectiveRightTab && availablePanels[effectiveRightTab])
  const mainLayout = useDefaultLayout({
    id: '3dns:layout-main',
    panelIds: [...(leftPanelShown ? ['sidebar-left'] : []), 'center', ...(rightPanelShown ? ['sidebar-right'] : [])],
    storage: localStorage
  })
  const centerLayout = useDefaultLayout({
    id: '3dns:layout-center',
    panelIds: ['canvas', ...(showBottomPanel ? ['bottom'] : [])],
    storage: localStorage
  })

  // Dynamically build available center viewport Canvases from active extensions
  const availableCanvases = useMemo(() => {
    const list: ExtensionCanvas[] = []
    activeExtensions.forEach(extension => {
      if (extension.canvases) {
        extension.canvases.forEach(c => {
          if (!list.some(existing => existing.id === c.id)) {
            list.push(c)
          }
        })
      }
    })
    list.sort((a, b) => (a.order ?? 100) - (b.order ?? 100) || a.label.localeCompare(b.label))
    return list
  }, [activeExtensions])

  // Dynamically build available Bottom Panels
  const availableBottomPanels = useMemo(() => {
    const list: { id: string; label: string; icon?: IconComponent; component: React.FC }[] = []
    activeExtensions.forEach(extension => {
      if (extension.bottomPanels) {
        extension.bottomPanels.forEach(panel => {
          if (typeof panel === 'function') {
            list.push({ id: extension.id, label: extension.name || extension.id, icon: extension.icon, component: panel })
          } else {
            list.push(panel)
          }
        })
      } else if (extension.bottomPanel) {
        if (typeof extension.bottomPanel === 'function') {
          list.push({ id: extension.id, label: extension.name || extension.id, icon: extension.icon, component: extension.bottomPanel })
        } else {
          list.push(extension.bottomPanel)
        }
      }
    })
    if (list.length === 0) {
      list.push({
        id: 'default-console',
        label: 'Console',
        icon: TerminalSquare,
        component: () => (
          <div style={{ padding: '15px' }}>
            <h3 style={{ margin: '0 0 6px 0', fontSize: '13px' }}>Console & Telemetry</h3>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0 }}>
              System simulation logs and command stream.
            </p>
          </div>
        )
      })
    }
    return list
  }, [activeExtensions])

  const effectiveBottomTab = useMemo(() => {
    if (activeBottomTab && availableBottomPanels.some(p => p.id === activeBottomTab)) {
      return activeBottomTab
    }
    return availableBottomPanels[0]?.id || null
  }, [activeBottomTab, availableBottomPanels])

  const handleContextMenu = (e: React.MouseEvent, side: 'left' | 'right') => {
    e.preventDefault()
    e.stopPropagation()
    setContextMenu({ x: e.clientX, y: e.clientY, side })
  }

  // Helpers to render the dynamic activity bar buttons
  const renderActivityButtons = (
    tabs: string[],
    activeTab: string | null,
    setActiveTab: (tab: string) => void,
    isSidebarVisible: boolean,
    setSidebarVisible: (v: boolean) => void,
    side: 'left' | 'right'
  ) => {
    return tabs.map(tabId => {
      const panel = availablePanels[tabId]
      if (!panel) return null
      const Icon = panel.icon
      return (
        <button
          key={tabId}
          className={`icon-btn ${isSidebarVisible && activeTab === tabId ? 'active' : ''}`}
          onClick={() => {
            if (isSidebarVisible && activeTab === tabId) setSidebarVisible(false)
            else { setSidebarVisible(true); setActiveTab(tabId) }
          }}
          onContextMenuCapture={(e) => handleContextMenu(e, side)}
          title={panel.label}
        >
          <Icon size={24} />
        </button>
      )
    })
  }

  const effectiveCanvasId =
    activeCanvasId && availableCanvases.some(c => c.id === activeCanvasId)
      ? activeCanvasId
      : (availableCanvases[0]?.id ?? null)

  const keepMountedCanvases = useMemo(
    () => availableCanvases.filter(c => c.keepMounted),
    [availableCanvases]
  )

  const renderCanvasBody = (canvasId: string | null) => {
    if (availableCanvases.length === 0) {
      return (
        <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '8px', color: 'var(--text-secondary)', fontSize: '12px', padding: '24px', textAlign: 'center' }}>
          <div>No viewport canvas extensions are active.</div>
          <button
            type="button"
            onClick={() => useLayoutStore.getState().openSettings('core.extensions')}
            style={{
              background: 'var(--bg-input)',
              border: '1px solid var(--ui-border-input)',
              borderRadius: '4px',
              color: 'var(--text-primary)',
              fontSize: '11px',
              padding: '4px 10px',
              cursor: 'pointer'
            }}
          >
            Open Extensions
          </button>
        </div>
      )
    }

    const activeCanvas = availableCanvases.find(c => c.id === canvasId)
    const ActiveComponent = activeCanvas && !activeCanvas.keepMounted ? activeCanvas.component : null

    return (
      <>
        {keepMountedCanvases.map(canvas => {
          const isVisible = canvas.id === canvasId
          const Comp = canvas.component
          return (
            <div
              key={canvas.id}
              style={{
                width: '100%',
                height: '100%',
                position: 'relative',
                overflow: 'hidden',
                display: isVisible ? 'block' : 'none'
              }}
            >
              <PanelErrorBoundary panelName={canvas.label}>
                <Comp />
              </PanelErrorBoundary>
            </div>
          )
        })}

        {ActiveComponent && activeCanvas && (
          <div style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden' }}>
            <PanelErrorBoundary panelName={activeCanvas.label}>
              <ActiveComponent />
            </PanelErrorBoundary>
          </div>
        )}
      </>
    )
  }

  return (
    <div className="app-container">
      <div className="topbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingRight: '10px' }}>
        <div style={{ fontWeight: 600, fontSize: '12px', letterSpacing: '0.5px' }}>3DNS - Neuro-Visualizer</div>
        <GlobalSearch />
        <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
          <button className={`topbar-btn ${showLeftSidebar ? 'active' : ''}`} onClick={() => setShowLeftSidebar(!showLeftSidebar)} title="Toggle Left Sidebar">
            <VSToggleIcon active={showLeftSidebar} type="left" />
          </button>
          <button className={`topbar-btn ${showBottomPanel ? 'active' : ''}`} onClick={() => setShowBottomPanel(!showBottomPanel)} title="Toggle Bottom Panel">
            <VSToggleIcon active={showBottomPanel} type="bottom" />
          </button>
          <button className={`topbar-btn ${showRightSidebar ? 'active' : ''}`} onClick={() => setShowRightSidebar(!showRightSidebar)} title="Toggle Right Sidebar">
            <VSToggleIcon active={showRightSidebar} type="right" />
          </button>

          <div style={{ width: '1px', height: '14px', backgroundColor: 'var(--ui-border)', margin: '0 4px' }} />

          <button className="topbar-btn" onClick={() => useLayoutStore.getState().openSettings('core.layout')} title="Layout settings">
            <Layout size={16} />
          </button>
        </div>
      </div>

      <EntityContextMenu />
      <SettingsPage />
      <DocsPage />
      <PrototypeNoticeModal />

      <div className="main-body">
        {contextMenu && (
          <div
            style={{
              position: 'fixed',
              top: contextMenu.y,
              ...(contextMenu.side === 'left' ? { left: contextMenu.x } : { right: window.innerWidth - contextMenu.x }),
              zIndex: 1000,
              backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--ui-border)', borderRadius: '4px', padding: '4px 0', minWidth: '160px',
              boxShadow: '0 4px 12px var(--ui-shadow)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {Object.keys(availablePanels).map(panelId => {
              const panel = availablePanels[panelId]
              const isActive = contextMenu.side === 'left' ? visibleLeftTabs.includes(panelId) : visibleRightTabs.includes(panelId)
              return (
                <div
                  key={panelId}
                  className="context-menu-item"
                  style={{ padding: '6px 12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--text-primary)' }}
                  onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--bg-hover)'; e.currentTarget.style.color = 'var(--text-interactive)' }}
                  onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = 'var(--text-primary)' }}
                  onClick={() => {
                    if (contextMenu.side === 'left') {
                      if (isActive) {
                        setHiddenTabs([...hiddenTabs, panelId])
                        setLeftSidebarTabs(leftSidebarTabs.filter(id => id !== panelId))
                        if (effectiveLeftTab === panelId) setActiveLeftTab(visibleLeftTabs.find(id => id !== panelId) || null)
                      } else {
                        setHiddenTabs(hiddenTabs.filter(id => id !== panelId))
                        if (!leftSidebarTabs.includes(panelId)) setLeftSidebarTabs([...leftSidebarTabs, panelId])
                        setRightSidebarTabs(rightSidebarTabs.filter(id => id !== panelId))
                        if (effectiveRightTab === panelId) setActiveRightTab(visibleRightTabs.find(id => id !== panelId) || null)
                      }
                    } else {
                      if (isActive) {
                        setHiddenTabs([...hiddenTabs, panelId])
                        setRightSidebarTabs(rightSidebarTabs.filter(id => id !== panelId))
                        if (effectiveRightTab === panelId) setActiveRightTab(visibleRightTabs.find(id => id !== panelId) || null)
                      } else {
                        setHiddenTabs(hiddenTabs.filter(id => id !== panelId))
                        if (!rightSidebarTabs.includes(panelId)) setRightSidebarTabs([...rightSidebarTabs, panelId])
                        setLeftSidebarTabs(leftSidebarTabs.filter(id => id !== panelId))
                        if (effectiveLeftTab === panelId) setActiveLeftTab(visibleLeftTabs.find(id => id !== panelId) || null)
                      }
                    }
                    setContextMenu(null)
                  }}
                >
                  <div style={{ width: '16px', display: 'flex', justifyContent: 'center' }}>
                    {isActive && <Check size={14} />}
                  </div>
                  {panel.label}
                </div>
              )
            })}
          </div>
        )}

        {/* Left Activity Bar */}
        {showLeftActivityBar && (
          <div className="activity-bar" onContextMenuCapture={(e) => handleContextMenu(e, 'left')}>
            <div className="activity-group">
              {renderActivityButtons(visibleLeftTabs, effectiveLeftTab, setActiveLeftTab, showLeftSidebar, setShowLeftSidebar, 'left')}
            </div>
            <div className="activity-group">
              <button
                className={`icon-btn ${showBottomPanel ? 'active' : ''}`}
                onClick={() => setShowBottomPanel(!showBottomPanel)}
                onContextMenuCapture={(e) => handleContextMenu(e, 'left')}
                title="Toggle Bottom Panel"
              >
                <TerminalSquare size={24} />
              </button>
              <button
                className="icon-btn"
                onClick={() => useLayoutStore.getState().openDocs()}
                onContextMenuCapture={(e) => handleContextMenu(e, 'left')}
                title="Docs: credits, datasets, methods"
              >
                <Library size={24} />
              </button>
              <button
                className="icon-btn"
                onClick={() => useLayoutStore.getState().openSettings()}
                onContextMenuCapture={(e) => handleContextMenu(e, 'left')}
                title="Settings (Ctrl+,)"
              >
                <Settings size={24} />
              </button>
            </div>
          </div>
        )}

        <PanelGroup id="3dns-main" defaultLayout={mainLayout.defaultLayout} onLayoutChanged={mainLayout.onLayoutChanged} orientation="horizontal" style={{ flex: 1, minWidth: 0, width: 'calc(100vw - 100px)', height: '100%' }}>

          {/* Left Dynamic Sidebar */}
          {showLeftSidebar && effectiveLeftTab && availablePanels[effectiveLeftTab] && (
            <Panel id="sidebar-left" defaultSize="20%" minSize="15%" maxSize="60%" className="sidebar">
              <PanelErrorBoundary panelName={availablePanels[effectiveLeftTab].label}>
                {React.createElement(availablePanels[effectiveLeftTab].component)}
              </PanelErrorBoundary>
            </Panel>
          )}

          {showLeftSidebar && <PanelResizeHandle className="resize-handle-vertical" />}

          {/* Center Area */}
          <Panel id="center" defaultSize="55%" className="center-panel" style={{ position: 'relative' }}>
            <PanelGroup id="3dns-center" defaultLayout={centerLayout.defaultLayout} onLayoutChanged={centerLayout.onLayoutChanged} orientation="vertical">
              <Panel id="canvas" defaultSize="75%" className="main-canvas" onContextMenu={(e) => e.preventDefault()} style={{ position: 'relative', display: 'flex', flexDirection: 'column' }}>
                {/* Single canvas host: the canvas header bar (picker + split buttons) was removed; split state stays dormant in layoutStore for future UI. */}
                <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
                  <TopicCanvasBadge />
                  {renderCanvasBody(effectiveCanvasId)}
                </div>

                {/* Transport Bar (visible when a loaded extension declares playable content) */}
                <TransportBar />
              </Panel>

              {showBottomPanel && <PanelResizeHandle className="resize-handle-horizontal" />}

              {showBottomPanel && (
                <Panel id="bottom" defaultSize="25%" minSize="15%" maxSize="50%" className="bottom-panel" style={{ display: 'flex', flexDirection: 'column', padding: 0 }}>
                  {/* Bottom Panel Tab Header */}
                  <div
                    style={{
                      height: '28px',
                      backgroundColor: 'var(--bg-shell)',
                      borderBottom: '1px solid var(--ui-border)',
                      display: 'flex',
                      alignItems: 'center',
                      padding: '0 8px',
                      gap: '4px',
                      flexShrink: 0,
                      overflowX: 'auto'
                    }}
                  >
                    {availableBottomPanels.map(panel => {
                      const Icon = panel.icon || TerminalSquare
                      const isCurrent = effectiveBottomTab === panel.id
                      return (
                        <button
                          key={panel.id}
                          onClick={() => setActiveBottomTab(panel.id)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '3px 10px',
                            fontSize: '11px',
                            fontWeight: isCurrent ? 600 : 400,
                            backgroundColor: isCurrent ? 'color-mix(in srgb, var(--accent-active) 10%, transparent)' : 'transparent',
                            color: isCurrent ? 'var(--accent-active)' : 'var(--text-secondary)',
                            border: 'none',
                            borderBottom: `2px solid ${isCurrent ? 'var(--accent-active)' : 'transparent'}`,
                            borderRadius: '3px 3px 0 0',
                            cursor: 'pointer'
                          }}
                        >
                          <Icon size={12} />
                          <span>{panel.label}</span>
                        </button>
                      )
                    })}
                  </div>

                  {/* Bottom Panel Content Area */}
                  <div style={{ flex: 1, overflow: 'auto', position: 'relative' }}>
                    {(() => {
                      const currentPanel = availableBottomPanels.find(p => p.id === effectiveBottomTab) || availableBottomPanels[0]
                      if (!currentPanel) return null
                      const Component = currentPanel.component
                      return (
                        <PanelErrorBoundary panelName={currentPanel.label}>
                          <Component />
                        </PanelErrorBoundary>
                      )
                    })()}
                  </div>
                </Panel>
              )}
            </PanelGroup>
          </Panel>

          {showRightSidebar && <PanelResizeHandle className="resize-handle-vertical" />}

          {/* Right Dynamic Sidebar */}
          {showRightSidebar && effectiveRightTab && availablePanels[effectiveRightTab] && (
            <Panel id="sidebar-right" defaultSize="25%" minSize="15%" maxSize="60%" className="right-sidebar">
              <PanelErrorBoundary panelName={availablePanels[effectiveRightTab].label}>
                {React.createElement(availablePanels[effectiveRightTab].component)}
              </PanelErrorBoundary>
            </Panel>
          )}

        </PanelGroup>

        {/* Right Activity Bar */}
        {showRightActivityBar && (
          <div className="activity-bar" onContextMenuCapture={(e) => handleContextMenu(e, 'right')}>
            <div className="activity-group">
              {renderActivityButtons(visibleRightTabs, effectiveRightTab, setActiveRightTab, showRightSidebar, setShowRightSidebar, 'right')}
            </div>
          </div>
        )}

      </div>

      <StatusBar />
      <LoadingTasks />
    </div>
  )
}
