import { Canvas } from '@react-three/fiber'
import { Bvh, CameraControls, ContactShadows } from '@react-three/drei'
import React, { useRef, useState, useEffect, useMemo } from 'react'
import { SquareTerminal as TerminalSquare, Settings, Layout, Check, Box, ChevronDown, Columns2, Rows2, Square, ArrowLeftRight, X, Library } from 'lucide-react'
import { Panel, Group as PanelGroup, Separator as PanelResizeHandle, useDefaultLayout } from 'react-resizable-panels'
import { useStore } from './store/useStore'
import { useLayoutStore } from './store/layoutStore'
import { Suspense } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { GlobalLoader } from './components/GlobalLoader'
import { CameraController } from './components/CameraController'
import { EntityRenderer } from './components/EntityRenderer'
import { RenderPipeline } from './components/look/RenderPipeline'

import { useExtensionStore } from './store/extensionStore'
import type { IconComponent } from './types/engine'
import { EntityContextMenu } from './components/EntityContextMenu'
import { SettingsPage } from './components/settings/SettingsPage'
import { DocsPage } from './components/docs/DocsPage'
import { PanelErrorBoundary } from './components/PanelErrorBoundary'
import { StatusBar } from './components/StatusBar'
import { TransportBar } from './components/TransportBar'
import { TopicSearch, TopicCanvasBadge } from './components/TopicSearch'
import { NavCluster } from './components/controls/NavCluster'

// --- GLOBAL LOADING UI ---

const VSToggleIcon = ({ active, type }: { active: boolean, type: 'left' | 'bottom' | 'right' }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
    <path fillRule="evenodd" clipRule="evenodd" d="M2 3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V3zm1 0v10h10V3H3z" />
    {type === 'left' && (active ? <rect x="3" y="3" width="4" height="10" /> : <rect x="6" y="3" width="1" height="10" />)}
    {type === 'bottom' && (active ? <rect x="3" y="9" width="10" height="4" /> : <rect x="3" y="9" width="10" height="1" />)}
    {type === 'right' && (active ? <rect x="9" y="3" width="4" height="10" /> : <rect x="9" y="3" width="1" height="10" />)}
  </svg>
)

// --- PANEL REGISTRY ---
const PANELS: Record<string, { icon: IconComponent, label: string, component: React.FC }> = {
}

export default function App() {
  const [contextMenu, setContextMenu] = useState<{ x: number, y: number, side: 'left' | 'right' } | null>(null)
  const [isCanvasDropdownOpen, setIsCanvasDropdownOpen] = useState(false)
  const [isSecondaryCanvasDropdownOpen, setIsSecondaryCanvasDropdownOpen] = useState(false)

  const controlsRef = useRef<CameraControls | null>(null)
  const isModifierPressed = useRef(false)
  const wheelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.key === 'Shift' || e.key === 'Control') && !isModifierPressed.current) {
        isModifierPressed.current = true
        if (controlsRef.current) {
          controlsRef.current.mouseButtons.left = 2 // TRUCK (Pan) on Shift/Ctrl + Left Click
        }
      }
    }
    const handleKeyUp = (e: KeyboardEvent) => {
      if ((e.key === 'Shift' || e.key === 'Control') && isModifierPressed.current) {
        isModifierPressed.current = false
        if (controlsRef.current) {
          controlsRef.current.mouseButtons.left = 1 // Back to ROTATE
        }
      }
    }
    const handleGlobalPointerUp = () => {
      useStore.getState().setActiveNavAction(null)
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('pointerup', handleGlobalPointerUp)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('pointerup', handleGlobalPointerUp)
      if (wheelTimerRef.current) clearTimeout(wheelTimerRef.current)
    }
  }, [])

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
      setIsCanvasDropdownOpen(false)
      setIsSecondaryCanvasDropdownOpen(false)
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
    setShowLeftSidebar,
    setShowRightSidebar,
    setShowBottomPanel,
    activeCanvasId,
    setActiveCanvasId,
    secondaryCanvasId,
    setSecondaryCanvasId,
    canvasSplitMode,
    setCanvasSplitMode,
    swapCanvases,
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
    setShowLeftSidebar: state.setShowLeftSidebar,
    setShowRightSidebar: state.setShowRightSidebar,
    setShowBottomPanel: state.setShowBottomPanel,
    activeCanvasId: state.activeCanvasId,
    setActiveCanvasId: state.setActiveCanvasId,
    secondaryCanvasId: state.secondaryCanvasId,
    setSecondaryCanvasId: state.setSecondaryCanvasId,
    canvasSplitMode: state.canvasSplitMode,
    setCanvasSplitMode: state.setCanvasSplitMode,
    swapCanvases: state.swapCanvases,
    activeBottomTab: state.activeBottomTab,
    setActiveBottomTab: state.setActiveBottomTab
  })))

  const activeExtensionsRecord = useExtensionStore(state => state.activeExtensions)
  const registeredExtensions = useExtensionStore(state => state.registeredExtensions)

  const activeExtensions = useMemo(() => {
    return Object.keys(activeExtensionsRecord)
      .filter(id => activeExtensionsRecord[id])
      .map(id => registeredExtensions[id])
      .filter(Boolean)
  }, [activeExtensionsRecord, registeredExtensions])

  // Dynamically build the available panels by combining default ones with the active extensions' panels
  const availablePanels = { ...PANELS }
  const dynamicLeftTabs = leftSidebarTabs.filter(id => !hiddenTabs.includes(id))
  const dynamicRightTabs = rightSidebarTabs.filter(id => !hiddenTabs.includes(id))

  const panelMeta: Record<string, { pinned?: boolean; order?: number }> = {}

  activeExtensions.forEach(extension => {
    if (extension.sidebarPanels) {
      extension.sidebarPanels.forEach(panel => {
        availablePanels[panel.id] = { icon: panel.icon, label: panel.label, component: panel.component }
        panelMeta[panel.id] = { pinned: panel.pinned, order: panel.order }
        if (!hiddenTabs.includes(panel.id) && !dynamicLeftTabs.includes(panel.id) && !dynamicRightTabs.includes(panel.id)) {
          if (panel.defaultPosition === 'left') {
            dynamicLeftTabs.push(panel.id)
          } else if (panel.defaultPosition === 'right') {
            dynamicRightTabs.push(panel.id)
          }
        }
      })
    }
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

  dynamicLeftTabs.sort(sortTabs)
  dynamicRightTabs.sort(sortTabs)

  // Ignore unknown/persisted panel IDs gracefully when an extension is absent or disabled
  const visibleLeftTabs = dynamicLeftTabs.filter(id => Boolean(availablePanels[id]))
  const visibleRightTabs = dynamicRightTabs.filter(id => Boolean(availablePanels[id]))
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

  // Dynamically build available center viewport Canvases
  const availableCanvases = useMemo(() => {
    const list: { id: string; label: string; icon?: IconComponent; component?: React.FC }[] = [
      { id: 'anatomy-3d', label: '3D Anatomy', icon: Box }
    ]
    activeExtensions.forEach(extension => {
      if (extension.canvases) {
        extension.canvases.forEach(c => {
          if (!list.some(existing => existing.id === c.id)) {
            list.push(c)
          }
        })
      }
    })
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
            else { setSidebarVisible(true); setActiveTab(tabId); }
          }}
          onContextMenuCapture={(e) => handleContextMenu(e, side)}
          title={panel.label}
        >
          <Icon size={24} />
        </button>
      )
    })
  }

  return (
    <div className="app-container">
      <div className="topbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingRight: '10px' }}>
        <div style={{ fontWeight: 600, fontSize: '12px', letterSpacing: '0.5px' }}>3DNS - Neuro-Visualizer</div>
        <TopicSearch />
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
                  onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--bg-hover)'; e.currentTarget.style.color = 'var(--text-interactive)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = 'var(--text-primary)'; }}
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
            <GlobalLoader />
            <PanelGroup id="3dns-center" defaultLayout={centerLayout.defaultLayout} onLayoutChanged={centerLayout.onLayoutChanged} orientation="vertical">
              <Panel id="canvas" defaultSize="75%" className="main-canvas" onContextMenu={(e) => e.preventDefault()} style={{ position: 'relative', display: 'flex', flexDirection: 'column' }}>
                {/* 3D WebGL Canvas Layer Definition (Preserved mounted in DOM to prevent WebGL context loss) */}
                {(() => {
                  const effectivePrimaryCanvasId = availableCanvases.some(c => c.id === activeCanvasId)
                    ? activeCanvasId
                    : (availableCanvases[0]?.id ?? 'anatomy-3d')
                  const effectiveSecondaryCanvasId = availableCanvases.some(c => c.id === secondaryCanvasId)
                    ? secondaryCanvasId
                    : (availableCanvases.find(c => c.id !== effectivePrimaryCanvasId)?.id ?? availableCanvases[0]?.id ?? 'anatomy-3d')

                  const isThreeInPrimary = effectivePrimaryCanvasId === 'anatomy-3d'
                  const isThreeInSecondary = canvasSplitMode !== 'single' && effectiveSecondaryCanvasId === 'anatomy-3d'
                  const isThreeActive = isThreeInPrimary || isThreeInSecondary

                  const getEngineDesc = (canvasId: string) => {
                    if (canvasId === 'anatomy-3d') return 'Three.js R3F Engine'
                    if (canvasId === 'connectome-2d') return 'Cytoscape.js Connectome'
                    return '2D Viewport'
                  }

                  const handleSelectPrimaryCanvas = (canvasId: string) => {
                    if (canvasSplitMode !== 'single' && canvasId === effectiveSecondaryCanvasId) {
                      swapCanvases()
                      return
                    }
                    setActiveCanvasId(canvasId)
                  }

                  const handleSelectSecondaryCanvas = (canvasId: string) => {
                    if (canvasId === effectivePrimaryCanvasId) {
                      swapCanvases()
                      return
                    }
                    setSecondaryCanvasId(canvasId)
                  }

                  const render2DCanvas = (canvasId: string) => {
                    const selectedCanvas = availableCanvases.find(c => c.id === canvasId)
                    if (!selectedCanvas || !selectedCanvas.component) {
                      return (
                        <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '12px' }}>
                          Canvas not available.
                        </div>
                      )
                    }
                    const Component = selectedCanvas.component
                    return (
                      <div style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden' }}>
                        <PanelErrorBoundary panelName={selectedCanvas.label}>
                          <Component />
                        </PanelErrorBoundary>
                      </div>
                    )
                  }

                  const threeCanvasElement = (
                    <div
                      style={{ width: '100%', height: '100%', position: 'relative' }}
                      onWheelCapture={(e) => {
                        if (wheelTimerRef.current) clearTimeout(wheelTimerRef.current)

                        if (e.ctrlKey) {
                          // Touchpad pinch-to-zoom (arrives as wheel with ctrlKey)
                          useStore.getState().setActiveNavAction('zoom')
                        } else {
                          const isLikelyMouseWheel = e.deltaX === 0 && (e.deltaMode === 1 || (Math.abs(e.deltaY) >= 50 && (e.deltaY % 100 === 0 || e.deltaY % 120 === 0)))
                          if (isLikelyMouseWheel && !e.shiftKey) {
                            useStore.getState().setActiveNavAction('zoom')
                          } else {
                            // Touchpad two-finger scroll pan (or Shift + wheel pan)
                            if (controlsRef.current && !isLikelyMouseWheel) {
                              controlsRef.current.truck(-e.deltaX * 0.003, e.deltaY * 0.003, true)
                              e.stopPropagation()
                            }
                            useStore.getState().setActiveNavAction('pan')
                          }
                        }

                        wheelTimerRef.current = setTimeout(() => {
                          useStore.getState().setActiveNavAction(null)
                        }, 180)
                      }}
                    >
                      <Canvas
                        onContextMenu={(e) => e.preventDefault()}
                        onPointerDownCapture={(e) => {
                          if (controlsRef.current) {
                            if (e.shiftKey || e.ctrlKey || e.button === 1 || e.button === 2) {
                              controlsRef.current.mouseButtons.left = 2 // TRUCK (Pan)
                              useStore.getState().setActiveNavAction('pan')
                            } else if (e.button === 0) {
                              controlsRef.current.mouseButtons.left = 1 // ROTATE
                              useStore.getState().setActiveNavAction('orbit')
                            }
                          }
                        }}
                        onPointerUpCapture={() => {
                          useStore.getState().setActiveNavAction(null)
                        }}
                        camera={{ position: [0, 1.0, 3], near: 0.001, far: 100 }}
                        onPointerMissed={(e) => {
                          if (e.type === 'click' && (e as MouseEvent).detail === 2) {
                            useStore.getState().setTargetBounds({ center: [0, 1.0, 0], radius: 1.0 })
                          }
                        }}
                      >
                        {/* Standard PBR Lighting */}
                        <ambientLight intensity={0.6} />
                        <directionalLight position={[10, 10, 10]} intensity={1.2} />
                        <directionalLight position={[-10, 5, -10]} intensity={0.5} />

                        <CameraController />
                        {/* Look effects: material uniforms always; post chain only while a post effect is on */}
                        <RenderPipeline />
                        <ContactShadows frames={1} resolution={512} scale={130} blur={2} opacity={0.5} far={10} color="var(--bg-shell, #000000)" />

                        <Suspense fallback={null}>
                          <Bvh firstHitOnly>
                            {/* Main Entity Base - Visibility toggled via Settings panel */}
                            <EntityRenderer />

                            {/* Active Extensions 3D Scenes */}
                            {activeExtensions.map(extension => {
                              if (!extension.sceneComponent) return null
                              return <extension.sceneComponent key={extension.id} />
                            })}
                          </Bvh>
                        </Suspense>

                        <CameraControls
                          ref={controlsRef}
                          makeDefault
                          minPolarAngle={0.05}
                          maxPolarAngle={Math.PI - 0.05}
                          mouseButtons={{
                            left: 1, // ACTION.ROTATE: Left click drag rotates / orbits
                            right: 2, // ACTION.TRUCK: Right click drag pans
                            wheel: 16, // ACTION.DOLLY: Wheel zooms
                            middle: 2, // ACTION.TRUCK: Middle click drag pans
                          }}
                          touches={{
                            one: 64, // ACTION.TOUCH_ROTATE: 1-finger click-drag rotate
                            two: 4096, // ACTION.TOUCH_DOLLY_TRUCK: 2-finger zoom and pan
                            three: 0, // ACTION.NONE
                          }}
                        />
                      </Canvas>

                      {/* Blender-style on-canvas 3D navigation cluster */}
                      <NavCluster controlsRef={controlsRef} />

                      {/* Floating controls on top of 3D canvas */}
                      {activeExtensions.some(ext => ext.floatingControls) && (
                        <div
                          className="canvas-floating-controls"
                          style={{
                            position: 'absolute',
                            bottom: '12px',
                            left: '50%',
                            transform: 'translateX(-50%)',
                            zIndex: 10,
                            display: 'flex',
                            gap: '8px',
                            alignItems: 'center',
                            pointerEvents: 'auto',
                            backgroundColor: 'color-mix(in srgb, var(--bg-elevated) 80%, transparent)',
                            backdropFilter: 'blur(8px)',
                            border: '1px solid var(--ui-border)',
                            borderRadius: '6px',
                            padding: '4px 8px',
                            boxShadow: '0 4px 12px var(--ui-shadow)'
                          }}
                        >
                          {activeExtensions.map(extension => {
                            if (!extension.floatingControls) return null
                            return <extension.floatingControls key={extension.id} />
                          })}
                        </div>
                      )}
                    </div>
                  )

                  const renderPrimaryHeader = () => {
                    const activeItem = availableCanvases.find(c => c.id === effectivePrimaryCanvasId) || availableCanvases[0]
                    const Icon = activeItem?.icon || Box
                    return (
                      <div
                        style={{
                          height: '28px',
                          backgroundColor: 'var(--bg-shell)',
                          borderBottom: '1px solid var(--ui-border)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '0 8px',
                          zIndex: 20,
                          flexShrink: 0
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <div style={{ position: 'relative' }}>
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                setIsCanvasDropdownOpen(!isCanvasDropdownOpen)
                              }}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                                background: 'var(--bg-input)',
                                border: '1px solid var(--ui-border-input)',
                                borderRadius: '3px',
                                color: 'var(--text-primary)',
                                fontSize: '11px',
                                fontWeight: 600,
                                padding: '2px 8px',
                                cursor: 'pointer'
                              }}
                              title="Select Canvas Viewport"
                            >
                              <Icon size={13} color="var(--accent-active)" />
                              <span>{activeItem?.label || '3D Anatomy'}</span>
                              <ChevronDown size={11} color="var(--text-secondary)" />
                            </button>

                            {isCanvasDropdownOpen && (
                              <div
                                style={{
                                  position: 'absolute',
                                  top: '26px',
                                  left: 0,
                                  zIndex: 1000,
                                  backgroundColor: 'var(--bg-elevated)',
                                  border: '1px solid var(--ui-border)',
                                  borderRadius: '4px',
                                  minWidth: '190px',
                                  boxShadow: '0 6px 16px var(--ui-shadow)',
                                  padding: '4px 0'
                                }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                {availableCanvases.map(canvas => {
                                  const ItemIcon = canvas.icon || Box
                                  const isActive = canvas.id === effectivePrimaryCanvasId
                                  return (
                                    <div
                                      key={canvas.id}
                                      onClick={() => {
                                        handleSelectPrimaryCanvas(canvas.id)
                                        setIsCanvasDropdownOpen(false)
                                      }}
                                      style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '8px',
                                        padding: '6px 10px',
                                        fontSize: '11px',
                                        color: isActive ? 'var(--accent-active)' : 'var(--text-primary)',
                                        backgroundColor: isActive ? 'color-mix(in srgb, var(--accent-active) 8%, transparent)' : 'transparent',
                                        cursor: 'pointer'
                                      }}
                                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--bg-hover)')}
                                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = isActive ? 'color-mix(in srgb, var(--accent-active) 8%, transparent)' : 'transparent')}
                                    >
                                      <ItemIcon size={13} />
                                      <span style={{ flex: 1 }}>{canvas.label}</span>
                                      {isActive && <Check size={12} color="var(--accent-active)" />}
                                    </div>
                                  )
                                })}
                              </div>
                            )}
                          </div>

                          <div style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>
                            {getEngineDesc(effectivePrimaryCanvasId)}
                          </div>
                        </div>

                        {/* Canvas Split Controls (Single, Columns/Vertical, Rows/Horizontal, Swap) */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                          {canvasSplitMode !== 'single' && (
                            <button
                              type="button"
                              onClick={swapCanvases}
                              style={{
                                background: 'transparent',
                                border: '1px solid var(--ui-border)',
                                borderRadius: '3px',
                                color: 'var(--text-secondary)',
                                padding: '3px 5px',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center'
                              }}
                              title="Swap split canvases"
                            >
                              <ArrowLeftRight size={12} />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setCanvasSplitMode('single')}
                            style={{
                              background: canvasSplitMode === 'single' ? 'var(--accent-active)' : 'transparent',
                              border: '1px solid var(--ui-border)',
                              borderRadius: '3px',
                              color: canvasSplitMode === 'single' ? 'var(--text-on-accent)' : 'var(--text-secondary)',
                              padding: '3px 5px',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center'
                            }}
                            title="Single canvas view"
                          >
                            <Square size={12} />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setCanvasSplitMode('vertical')
                              if (effectiveSecondaryCanvasId === effectivePrimaryCanvasId) {
                                const next = availableCanvases.find(c => c.id !== effectivePrimaryCanvasId)?.id || availableCanvases[0]?.id || 'anatomy-3d'
                                setSecondaryCanvasId(next)
                              }
                            }}
                            style={{
                              background: canvasSplitMode === 'vertical' ? 'var(--accent-active)' : 'transparent',
                              border: '1px solid var(--ui-border)',
                              borderRadius: '3px',
                              color: canvasSplitMode === 'vertical' ? 'var(--text-on-accent)' : 'var(--text-secondary)',
                              padding: '3px 5px',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center'
                            }}
                            title="Split side-by-side (columns)"
                          >
                            <Columns2 size={12} />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setCanvasSplitMode('horizontal')
                              if (effectiveSecondaryCanvasId === effectivePrimaryCanvasId) {
                                const next = availableCanvases.find(c => c.id !== effectivePrimaryCanvasId)?.id || availableCanvases[0]?.id || 'anatomy-3d'
                                setSecondaryCanvasId(next)
                              }
                            }}
                            style={{
                              background: canvasSplitMode === 'horizontal' ? 'var(--accent-active)' : 'transparent',
                              border: '1px solid var(--ui-border)',
                              borderRadius: '3px',
                              color: canvasSplitMode === 'horizontal' ? 'var(--text-on-accent)' : 'var(--text-secondary)',
                              padding: '3px 5px',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center'
                            }}
                            title="Split stacked (rows)"
                          >
                            <Rows2 size={12} />
                          </button>
                        </div>
                      </div>
                    )
                  }

                  const renderSecondaryHeader = () => {
                    const item = availableCanvases.find(c => c.id === effectiveSecondaryCanvasId) || availableCanvases[1] || availableCanvases[0]
                    const ItemIcon = item?.icon || Box
                    return (
                      <div
                        style={{
                          height: '28px',
                          backgroundColor: 'var(--bg-shell)',
                          borderBottom: '1px solid var(--ui-border)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '0 8px',
                          zIndex: 20,
                          flexShrink: 0
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <div style={{ position: 'relative' }}>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                setIsSecondaryCanvasDropdownOpen(!isSecondaryCanvasDropdownOpen)
                              }}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                                background: 'var(--bg-input)',
                                border: '1px solid var(--ui-border-input)',
                                borderRadius: '3px',
                                color: 'var(--text-primary)',
                                fontSize: '11px',
                                fontWeight: 600,
                                padding: '2px 8px',
                                cursor: 'pointer'
                              }}
                              title="Select Split Canvas Viewport"
                            >
                              <ItemIcon size={13} color="var(--accent-active)" />
                              <span>{item?.label || '2D Viewport'}</span>
                              <ChevronDown size={11} color="var(--text-secondary)" />
                            </button>

                            {isSecondaryCanvasDropdownOpen && (
                              <div
                                style={{
                                  position: 'absolute',
                                  top: '26px',
                                  left: 0,
                                  zIndex: 1000,
                                  backgroundColor: 'var(--bg-elevated)',
                                  border: '1px solid var(--ui-border)',
                                  borderRadius: '4px',
                                  minWidth: '190px',
                                  boxShadow: '0 6px 16px var(--ui-shadow)',
                                  padding: '4px 0'
                                }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                {availableCanvases.map(canvas => {
                                  const Icon = canvas.icon || Box
                                  const isActive = canvas.id === effectiveSecondaryCanvasId
                                  return (
                                    <div
                                      key={canvas.id}
                                      onClick={() => {
                                        handleSelectSecondaryCanvas(canvas.id)
                                        setIsSecondaryCanvasDropdownOpen(false)
                                      }}
                                      style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '8px',
                                        padding: '6px 10px',
                                        fontSize: '11px',
                                        color: isActive ? 'var(--accent-active)' : 'var(--text-primary)',
                                        backgroundColor: isActive ? 'color-mix(in srgb, var(--accent-active) 8%, transparent)' : 'transparent',
                                        cursor: 'pointer'
                                      }}
                                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--bg-hover)')}
                                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = isActive ? 'color-mix(in srgb, var(--accent-active) 8%, transparent)' : 'transparent')}
                                    >
                                      <Icon size={13} />
                                      <span style={{ flex: 1 }}>{canvas.label}</span>
                                      {isActive && <Check size={12} color="var(--accent-active)" />}
                                    </div>
                                  )
                                })}
                              </div>
                            )}
                          </div>

                          <div style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>
                            {getEngineDesc(effectiveSecondaryCanvasId)}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setCanvasSplitMode('single')}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text-secondary)',
                            cursor: 'pointer',
                            padding: '3px 5px',
                            display: 'inline-flex',
                            alignItems: 'center'
                          }}
                          title="Close split canvas (return to single view)"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    )
                  }

                  return (
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' }}>
                      {canvasSplitMode === 'single' ? (
                        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' }}>
                          {renderPrimaryHeader()}
                          <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
                            <TopicCanvasBadge />
                            {isThreeInPrimary && threeCanvasElement}
                            {!isThreeInPrimary && render2DCanvas(effectivePrimaryCanvasId)}
                          </div>
                        </div>
                      ) : (
                        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' }}>
                          <PanelGroup
                            id={`3dns-canvas-split-${canvasSplitMode}`}
                            orientation={canvasSplitMode === 'vertical' ? 'horizontal' : 'vertical'}
                          >
                            <Panel id="split-primary" defaultSize="50%" minSize="20%" style={{ display: 'flex', flexDirection: 'column', position: 'relative' }}>
                              {renderPrimaryHeader()}
                              <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
                                <TopicCanvasBadge />
                                {isThreeInPrimary && threeCanvasElement}
                                {!isThreeInPrimary && render2DCanvas(effectivePrimaryCanvasId)}
                              </div>
                            </Panel>

                            <PanelResizeHandle className={canvasSplitMode === 'vertical' ? 'resize-handle-vertical' : 'resize-handle-horizontal'} />

                            <Panel id="split-secondary" defaultSize="50%" minSize="20%" style={{ display: 'flex', flexDirection: 'column', position: 'relative' }}>
                              {renderSecondaryHeader()}
                              <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
                                {isThreeInSecondary && threeCanvasElement}
                                {!isThreeInSecondary && render2DCanvas(effectiveSecondaryCanvasId)}
                              </div>
                            </Panel>
                          </PanelGroup>
                        </div>
                      )}

                      {/* Preserved hidden Three.js canvas when neither pane displays 3D */}
                      {!isThreeActive && (
                        <div style={{ display: 'none' }}>
                          {threeCanvasElement}
                        </div>
                      )}
                    </div>
                  )
                })()}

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
    </div>
  )
}
