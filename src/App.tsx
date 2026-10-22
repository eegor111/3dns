import { Canvas } from '@react-three/fiber'
import { Bvh, CameraControls, ContactShadows } from '@react-three/drei'
import React, { useRef, useState, useEffect, useMemo } from 'react'
import { SquareTerminal as TerminalSquare, Settings, Layout, Check, Box, ChevronDown } from 'lucide-react'
import { Panel, Group as PanelGroup, Separator as PanelResizeHandle, useDefaultLayout } from 'react-resizable-panels'
import { useStore } from './store/useStore'
import { useLayoutStore } from './store/layoutStore'
import { Suspense } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { GlobalLoader } from './components/GlobalLoader'
import { CameraController } from './components/CameraController'
import { EntityRenderer } from './components/EntityRenderer'
import { RenderPipeline } from './components/look/RenderPipeline'

import { useModuleStore } from './store/moduleStore'
import type { IconComponent } from './types/engine'
import { EntityContextMenu } from './components/EntityContextMenu'
import { SettingsModal } from './components/settings/SettingsModal'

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

class PanelErrorBoundary extends React.Component<{ panelName: string, children: React.ReactNode }, { hasError: boolean, error: any }> {
  constructor(props: any) {
    super(props)
    this.state = { hasError: false, error: null }
  }
  static getDerivedStateFromError(error: any) {
    return { hasError: true, error }
  }
  componentDidCatch(error: any, info: any) {
    console.error(`Error in panel [${this.props.panelName}]:`, error, info)
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '15px', color: 'var(--text-secondary)' }}>
          <h4 style={{ color: 'var(--accent-danger)', margin: '0 0 8px 0' }}>Panel Error ({this.props.panelName})</h4>
          <p style={{ fontSize: '12px' }}>{this.state.error?.message || 'An error occurred.'}</p>
          <button
            onClick={() => this.setState({ hasError: false, error: null })}
            style={{
              marginTop: '10px',
              padding: '4px 10px',
              fontSize: '11px',
              background: 'transparent',
              border: '1px solid var(--ui-border)',
              color: 'var(--text-primary)',
              borderRadius: '4px',
              cursor: 'pointer'
            }}
          >
            Retry
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

export default function App() {
  const [contextMenu, setContextMenu] = useState<{ x: number, y: number, side: 'left' | 'right' } | null>(null)
  const [isCanvasDropdownOpen, setIsCanvasDropdownOpen] = useState(false)

  const controlsRef = useRef<any>(null)
  const isModifierPressed = useRef(false)

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.key === 'Shift' || e.key === 'Control') && !isModifierPressed.current) {
        isModifierPressed.current = true
        if (controlsRef.current) {
          controlsRef.current.mouseButtons.left = 1 // ROTATE on Shift/Ctrl + Left Click
        }
      }
    }
    const handleKeyUp = (e: KeyboardEvent) => {
      if ((e.key === 'Shift' || e.key === 'Control') && isModifierPressed.current) {
        isModifierPressed.current = false
        if (controlsRef.current) {
          controlsRef.current.mouseButtons.left = 2 // Back to TRUCK (Pan)
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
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
    activeBottomTab: state.activeBottomTab,
    setActiveBottomTab: state.setActiveBottomTab
  })))

  const activeModulesRecord = useModuleStore(state => state.activeModules)
  const registeredModules = useModuleStore(state => state.registeredModules)

  const activeModules = useMemo(() => {
    return Object.keys(activeModulesRecord)
      .filter(id => activeModulesRecord[id])
      .map(id => registeredModules[id])
      .filter(Boolean)
  }, [activeModulesRecord, registeredModules])

  // Dynamically build the available panels by combining default ones with the active engines' panels
  const availablePanels = { ...PANELS }
  const dynamicLeftTabs = leftSidebarTabs.filter(id => !hiddenTabs.includes(id))
  const dynamicRightTabs = rightSidebarTabs.filter(id => !hiddenTabs.includes(id))

  activeModules.forEach(module => {
    if (module.sidebarPanels) {
      module.sidebarPanels.forEach(panel => {
        availablePanels[panel.id] = { icon: panel.icon, label: panel.label, component: panel.component }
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

  // Enforce a fixed, predictable sort order for the activity bars
  const defaultOrder = ['explorer', 'connectome', 'circuits', 'inspector', 'camera', 'agent']
  const sortTabs = (a: string, b: string) => {
    const indexA = defaultOrder.indexOf(a)
    const indexB = defaultOrder.indexOf(b)

    // If both are built-in, maintain the hardcoded order
    if (indexA !== -1 && indexB !== -1) return indexA - indexB
    // Built-in tabs always come before dynamic engine tabs
    if (indexA !== -1) return -1
    if (indexB !== -1) return 1
    // Sort dynamic engine tabs alphabetically by ID for consistency
    return a.localeCompare(b)
  }

  dynamicLeftTabs.sort(sortTabs)
  dynamicRightTabs.sort(sortTabs)

  // Persisted panel sizes. The id lists must match the Panels actually rendered below,
  // so each combination of open/closed panels keeps its own remembered layout.
  const leftPanelShown = Boolean(showLeftSidebar && activeLeftTab && availablePanels[activeLeftTab])
  const rightPanelShown = Boolean(showRightSidebar && activeRightTab && availablePanels[activeRightTab])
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
    activeModules.forEach(module => {
      if (module.canvases) {
        module.canvases.forEach(c => {
          if (!list.some(existing => existing.id === c.id)) {
            list.push(c)
          }
        })
      }
    })
    return list
  }, [activeModules])

  // Dynamically build available Bottom Panels
  const availableBottomPanels = useMemo(() => {
    const list: { id: string; label: string; icon?: IconComponent; component: React.FC }[] = []
    activeModules.forEach(module => {
      if (module.bottomPanels) {
        module.bottomPanels.forEach(panel => {
          if (typeof panel === 'function') {
            list.push({ id: module.id, label: module.name || module.id, icon: module.icon, component: panel })
          } else {
            list.push(panel)
          }
        })
      } else if (module.bottomPanel) {
        if (typeof module.bottomPanel === 'function') {
          list.push({ id: module.id, label: module.name || module.id, icon: module.icon, component: module.bottomPanel })
        } else {
          list.push(module.bottomPanel)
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
  }, [activeModules])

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

  const [genderToggle, setGenderToggle] = useState('M')

  return (
    <div className="app-container">
      <div className="topbar" style={{ display: 'flex', justifyContent: 'space-between', paddingRight: '10px' }}>
        <div>3DNS - Neuro-Visualizer</div>
        <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
          <button
            style={{
              background: 'transparent',
              border: '1px solid var(--ui-border)',
              color: 'var(--text-primary)',
              borderRadius: '3px',
              width: '20px',
              height: '20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              fontSize: '11px',
              fontWeight: 'bold',
              marginRight: '8px'
            }}
            onClick={() => setGenderToggle(g => g === 'M' ? 'F' : 'M')}
            title="Toggle Gender (Placeholder)"
          >
            {genderToggle}
          </button>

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
      <SettingsModal />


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
              const isActive = contextMenu.side === 'left' ? dynamicLeftTabs.includes(panelId) : dynamicRightTabs.includes(panelId)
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
                        if (activeLeftTab === panelId) setActiveLeftTab(dynamicLeftTabs.find(id => id !== panelId) || null)
                      } else {
                        setHiddenTabs(hiddenTabs.filter(id => id !== panelId))
                        if (!leftSidebarTabs.includes(panelId)) setLeftSidebarTabs([...leftSidebarTabs, panelId])
                        setRightSidebarTabs(rightSidebarTabs.filter(id => id !== panelId))
                        if (activeRightTab === panelId) setActiveRightTab(dynamicRightTabs.find(id => id !== panelId) || null)
                      }
                    } else {
                      if (isActive) {
                        setHiddenTabs([...hiddenTabs, panelId])
                        setRightSidebarTabs(rightSidebarTabs.filter(id => id !== panelId))
                        if (activeRightTab === panelId) setActiveRightTab(dynamicRightTabs.find(id => id !== panelId) || null)
                      } else {
                        setHiddenTabs(hiddenTabs.filter(id => id !== panelId))
                        if (!rightSidebarTabs.includes(panelId)) setRightSidebarTabs([...rightSidebarTabs, panelId])
                        setLeftSidebarTabs(leftSidebarTabs.filter(id => id !== panelId))
                        if (activeLeftTab === panelId) setActiveLeftTab(dynamicLeftTabs.find(id => id !== panelId) || null)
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
              {renderActivityButtons(dynamicLeftTabs, activeLeftTab, setActiveLeftTab, showLeftSidebar, setShowLeftSidebar, 'left')}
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
          {showLeftSidebar && activeLeftTab && availablePanels[activeLeftTab] && (
            <Panel id="sidebar-left" defaultSize="20%" minSize="15%" maxSize="60%" className="sidebar">
              <PanelErrorBoundary panelName={availablePanels[activeLeftTab].label}>
                {React.createElement(availablePanels[activeLeftTab].component)}
              </PanelErrorBoundary>
            </Panel>
          )}

          {showLeftSidebar && <PanelResizeHandle className="resize-handle-vertical" />}

          {/* Center Area */}
          <Panel id="center" defaultSize="55%" className="center-panel" style={{ position: 'relative' }}>
            <GlobalLoader />
            <PanelGroup id="3dns-center" defaultLayout={centerLayout.defaultLayout} onLayoutChanged={centerLayout.onLayoutChanged} orientation="vertical">
              <Panel id="canvas" defaultSize="75%" className="main-canvas" onContextMenu={(e) => e.preventDefault()} style={{ position: 'relative', display: 'flex', flexDirection: 'column' }}>
                {/* Center Canvas Viewport Selector Bar */}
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
                      {(() => {
                        const activeItem = availableCanvases.find(c => c.id === activeCanvasId) || availableCanvases[0]
                        const Icon = activeItem?.icon || Box
                        return (
                          <>
                            <Icon size={13} color="var(--accent-active)" />
                            <span>{activeItem?.label || '3D Anatomy'}</span>
                            <ChevronDown size={11} color="var(--text-secondary)" />
                          </>
                        )
                      })()}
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
                          const Icon = canvas.icon || Box
                          const isActive = canvas.id === activeCanvasId
                          return (
                            <div
                              key={canvas.id}
                              onClick={() => {
                                setActiveCanvasId(canvas.id)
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
                              onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--bg-hover)'}
                              onMouseLeave={(e) => e.currentTarget.style.backgroundColor = isActive ? 'color-mix(in srgb, var(--accent-active) 8%, transparent)' : 'transparent'}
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
                    {availableCanvases.find(c => c.id === activeCanvasId)?.id === 'anatomy-3d' ? 'Three.js R3F Engine' : 'Cytoscape.js 2D Topology'}
                  </div>
                </div>

                {/* Main Viewport Content Area */}
                <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
                  {/* 3D WebGL Canvas Layer (Preserved mounted in DOM to prevent WebGL context loss) */}
                  <div style={{ width: '100%', height: '100%', display: activeCanvasId === 'anatomy-3d' ? 'block' : 'none' }}>
                    <Canvas
                      onContextMenu={(e) => e.preventDefault()}
                      onPointerDownCapture={(e) => {
                        if (controlsRef.current) {
                          if (e.shiftKey || e.ctrlKey) {
                            controlsRef.current.mouseButtons.left = 1 // ROTATE
                          } else {
                            controlsRef.current.mouseButtons.left = 2 // TRUCK (Pan)
                          }
                        }
                      }}
                      camera={{ position: [0, 1.0, 3], near: 0.001, far: 100 }}
                      onPointerMissed={(e) => {
                        if (e.type === 'click' && (e as MouseEvent).detail === 2) {
                          useStore.getState().setTargetBounds({ center: [0, 1.0, 0], radius: 1.0 });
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
                      <ContactShadows frames={1} resolution={512} scale={130} blur={2} opacity={0.5} far={10} color="#000000" />

                      <Suspense fallback={null}>
                        <Bvh firstHitOnly>
                          {/* Main Entity Base - Visibility toggled via Settings panel */}
                          <EntityRenderer />

                          {/* Active Modules 3D Scenes */}
                          {activeModules.map(module => {
                            if (!module.sceneComponent) return null;
                            return <module.sceneComponent key={module.id} />;
                          })}
                        </Bvh>
                      </Suspense>

                      <CameraControls
                        ref={controlsRef}
                        makeDefault
                        minPolarAngle={0.05}
                        maxPolarAngle={Math.PI - 0.05}
                        mouseButtons={{
                          left: 2, // ACTION.TRUCK: Left click drag pans (or rotates if Shift/Ctrl held)
                          right: 1, // ACTION.ROTATE: Right click drag rotates / orbits
                          wheel: 16, // ACTION.DOLLY: Wheel zooms
                          middle: 0, // ACTION.NONE
                        }}
                        touches={{
                          one: 128, // ACTION.TOUCH_TRUCK: 1-finger pan
                          two: 4096, // ACTION.TOUCH_DOLLY_TRUCK: 2-finger zoom and pan
                          three: 0, // ACTION.NONE
                        }}
                      />
                    </Canvas>

                    {/* Floating controls on top of 3D canvas above bottom panel border */}
                    {activeModules.some(m => m.floatingControls) && (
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
                        {activeModules.map(module => {
                          if (!module.floatingControls) return null;
                          return <module.floatingControls key={module.id} />;
                        })}
                      </div>
                    )}
                  </div>

                  {/* Alternate Viewport Canvases (e.g. 2D Cytoscape Connectome) */}
                  {activeCanvasId !== 'anatomy-3d' && (() => {
                    const selectedCanvas = availableCanvases.find(c => c.id === activeCanvasId)
                    if (!selectedCanvas || !selectedCanvas.component) return null
                    const Component = selectedCanvas.component
                    return (
                      <div style={{ width: '100%', height: '100%' }}>
                        <Component />
                      </div>
                    )
                  })()}
                </div>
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
          {showRightSidebar && activeRightTab && availablePanels[activeRightTab] && (
            <Panel id="sidebar-right" defaultSize="25%" minSize="15%" maxSize="60%" className="right-sidebar">
              <PanelErrorBoundary panelName={availablePanels[activeRightTab].label}>
                {React.createElement(availablePanels[activeRightTab].component)}
              </PanelErrorBoundary>
            </Panel>
          )}

        </PanelGroup>

        {/* Right Activity Bar */}
        {showRightActivityBar && (
          <div className="activity-bar" onContextMenuCapture={(e) => handleContextMenu(e, 'right')}>
            <div className="activity-group">
              {renderActivityButtons(dynamicRightTabs, activeRightTab, setActiveRightTab, showRightSidebar, setShowRightSidebar, 'right')}
            </div>
          </div>
        )}

      </div>
    </div>
  )
}
