import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, ContactShadows, useProgress } from '@react-three/drei'
import { EffectComposer, N8AO } from '@react-three/postprocessing'
import React, { useRef, useState, useEffect } from 'react'
import * as THREE from 'three'
import { Activity, Bone, Heart, Dumbbell, Files, BookOpen, SquareTerminal as TerminalSquare, Settings, Bot, Layout, PanelLeft, PanelBottom, PanelRight, Eye, EyeOff, Check, ListTree, Box } from 'lucide-react'
import { Panel, Group as PanelGroup, Separator as PanelResizeHandle } from 'react-resizable-panels'
import { useStore } from './store/useStore'
import { Suspense } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { GlobalLoader } from './components/GlobalLoader'
import { CameraController } from './components/CameraController'
import { SettingsPanel } from './components/panels/SettingsPanel'
import { EntityRenderer } from './components/EntityRenderer'

import { ModulesPanel } from './components/panels/ModulesPanel'
import { useModuleStore } from './store/moduleStore'
import { Cpu } from 'lucide-react'
import { Modal } from './components/Modal'

// --- GLOBAL LOADING UI ---

const VSToggleIcon = ({ active, type }: { active: boolean, type: 'left' | 'bottom' | 'right' }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
    <path fillRule="evenodd" clipRule="evenodd" d="M2 3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V3zm1 0v10h10V3H3z" />
    {type === 'left' && (active ? <rect x="3" y="3" width="4" height="10" /> : <rect x="6" y="3" width="1" height="10" />)}
    {type === 'bottom' && (active ? <rect x="3" y="9" width="10" height="4" /> : <rect x="3" y="9" width="10" height="1" />)}
    {type === 'right' && (active ? <rect x="9" y="3" width="4" height="10" /> : <rect x="9" y="3" width="1" height="10" />)}
  </svg>
)

const ToggleRow = ({ label, checked, onChange }: { label: string, checked: boolean, onChange: (c: boolean) => void }) => (
  <label className="toggle-row">
    <span>{label}</span>
    {checked ? <Eye size={18} color="var(--text-primary)" /> : <EyeOff size={18} color="var(--text-secondary)" />}
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ display: 'none' }} />
  </label>
)
// --- PANEL REGISTRY ---
const PANELS: Record<string, { icon: any, label: string, component: React.FC }> = {
  settings: { icon: Settings, label: 'Settings', component: SettingsPanel },
  engines: { icon: Cpu, label: 'Modules', component: ModulesPanel }
}



export default function App() {
  const [isLayoutModalOpen, setIsLayoutModalOpen] = useState(false)
  const [contextMenu, setContextMenu] = useState<{ x: number, y: number, side: 'left' | 'right' } | null>(null)

  useEffect(() => {
    const handleClickOutside = () => setContextMenu(null)
    window.addEventListener('click', handleClickOutside)
    return () => window.removeEventListener('click', handleClickOutside)
  }, [])

  // Global Zustand State for dynamic tab placement and layout visibility
  const {
    visibleSystems,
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
    setShowLeftActivityBar,
    setShowRightActivityBar,
    setShowLeftSidebar,
    setShowRightSidebar,
    setShowBottomPanel
  } = useStore(useShallow(state => ({
    visibleSystems: state.visibleSystems,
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
    setShowLeftActivityBar: state.setShowLeftActivityBar,
    setShowRightActivityBar: state.setShowRightActivityBar,
    setShowLeftSidebar: state.setShowLeftSidebar,
    setShowRightSidebar: state.setShowRightSidebar,
    setShowBottomPanel: state.setShowBottomPanel
  })))

  const activeModulesRecord = useModuleStore(state => state.activeModules)
  const registeredModules = useModuleStore(state => state.registeredModules)

  const activeModules = Object.keys(activeModulesRecord)
    .filter(id => activeModulesRecord[id])
    .map(id => registeredModules[id])
    .filter(Boolean)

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
  const defaultOrder = ['explorer', 'inspector', 'settings', 'agent', 'engines']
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

  const handleDrag = (isDragging: boolean) => {
    const canvas = document.getElementById('canvas');
    if (canvas) {
      canvas.style.pointerEvents = isDragging ? 'none' : 'auto';
    }
  }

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

          <button className="topbar-btn" onClick={() => setIsLayoutModalOpen(true)} title="Layout Controls">
            <Layout size={16} />
          </button>
        </div>
      </div>

      <Modal isOpen={isLayoutModalOpen} onClose={() => setIsLayoutModalOpen(false)} title="Customize Layout">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <ToggleRow label="Left Activity Bar" checked={showLeftActivityBar} onChange={setShowLeftActivityBar} />
          <ToggleRow label="Right Activity Bar" checked={showRightActivityBar} onChange={setShowRightActivityBar} />
          <ToggleRow label="Left Sidebar" checked={showLeftSidebar} onChange={setShowLeftSidebar} />
          <ToggleRow label="Right Sidebar" checked={showRightSidebar} onChange={setShowRightSidebar} />
          <ToggleRow label="Bottom Panel" checked={showBottomPanel} onChange={setShowBottomPanel} />
        </div>
      </Modal>

      <div className="main-body">
        {contextMenu && (
          <div
            style={{
              position: 'fixed',
              top: contextMenu.y,
              ...(contextMenu.side === 'left' ? { left: contextMenu.x } : { right: window.innerWidth - contextMenu.x }),
              zIndex: 1000,
              backgroundColor: 'var(--bg-secondary)', border: '1px solid var(--ui-border)', borderRadius: '4px', padding: '4px 0', minWidth: '160px',
              boxShadow: '0 4px 12px rgba(0,0,0,0.5)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {Object.keys(availablePanels).filter(id => id !== 'settings').map(panelId => {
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
                className={`icon-btn ${showLeftSidebar && activeLeftTab === 'settings' ? 'active' : ''}`}
                onClick={() => {
                  if (showLeftSidebar && activeLeftTab === 'settings') setShowLeftSidebar(false)
                  else { setShowLeftSidebar(true); setActiveLeftTab('settings'); }
                }}
                onContextMenuCapture={(e) => handleContextMenu(e, 'left')}
                title="Settings"
              >
                <Settings size={24} />
              </button>
            </div>
          </div>
        )}

        <PanelGroup autoSaveId="3dns-debug-layout-v3" orientation="horizontal" style={{ flex: 1, minWidth: 0, width: 'calc(100vw - 100px)', height: '100%' }}>

          {/* Left Dynamic Sidebar */}
          {showLeftSidebar && activeLeftTab && availablePanels[activeLeftTab] && (
            <Panel id="sidebar-left" order={1} defaultSize="20%" minSize="15%" maxSize="60%" className="sidebar">
              {React.createElement(availablePanels[activeLeftTab].component)}
            </Panel>
          )}

          {showLeftSidebar && <PanelResizeHandle className="resize-handle-vertical" onDragging={handleDrag} />}

          {/* Center Area */}
          <Panel id="center" order={2} defaultSize="55%" className="center-panel" style={{ position: 'relative' }}>
            <GlobalLoader />
            <PanelGroup autoSaveId="3dns-center-debug" orientation="vertical">
              <Panel id="canvas" order={1} defaultSize="75%" className="main-canvas">
                <Canvas
                  camera={{ position: [0, 1.0, 3], near: 0.001, far: 100 }}
                  onPointerMissed={(e) => {
                    if (e.type === 'click') {
                      const now = Date.now();
                      // @ts-ignore - attaching timestamp to the event object safely
                      if (now - (window.__lastClickTime || 0) < 300) {
                        useStore.getState().setTargetBounds({ center: [0, 1.0, 0], radius: 1.0 });
                      }
                      // @ts-ignore
                      window.__lastClickTime = now;
                    }
                  }}
                >
                  {/* Standard PBR Lighting */}
                  <ambientLight intensity={0.6} />
                  <directionalLight position={[10, 10, 10]} intensity={1.2} />
                  <directionalLight position={[-10, 5, -10]} intensity={0.5} />

                  <CameraController />
                  <ContactShadows resolution={512} scale={130} blur={2} opacity={0.5} far={10} color="#000000" />

                  <Suspense fallback={null}>
                    {/* Main Entity Base - Visibility toggled via Settings panel */}
                    <EntityRenderer />

                    {/* Active Modules 3D Scenes */}
                    {activeModules.map(module => {
                      if (!module.sceneComponent) return null;
                      return <module.sceneComponent key={module.id} />;
                    })}
                  </Suspense>

                  <OrbitControls
                    makeDefault
                    target={[0, 1.0, 0]}
                    minPolarAngle={Math.PI / 2}
                    maxPolarAngle={Math.PI / 2}
                  />
                </Canvas>
              </Panel>

              {showBottomPanel && <PanelResizeHandle className="resize-handle-horizontal" onDragging={handleDrag} />}

              {showBottomPanel && (
                <Panel id="bottom" order={2} defaultSize="25%" minSize="15%" maxSize="50%" className="bottom-panel">
                  {/* Render all bottom panels of active modules */}
                  <div style={{ display: 'flex', width: '100%', height: '100%', overflowX: 'auto' }}>
                    {activeModules.filter(e => e.bottomPanel).length > 0 ? (
                      activeModules.map(module => {
                        if (!module.bottomPanel) return null;
                        return (
                          <div key={module.id} style={{ minWidth: '300px', borderRight: '1px solid var(--ui-border)' }}>
                            <module.bottomPanel />
                          </div>
                        )
                      })
                    ) : (
                      <div style={{ padding: '15px' }}>
                        <h3>Bottom Panel</h3>
                        <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Default main explorer controls.</p>
                      </div>
                    )}
                  </div>
                </Panel>
              )}
            </PanelGroup>
          </Panel>

          {showRightSidebar && <PanelResizeHandle className="resize-handle-vertical" onDragging={handleDrag} />}

          {/* Right Dynamic Sidebar */}
          {showRightSidebar && activeRightTab && availablePanels[activeRightTab] && (
            <Panel id="sidebar-right" order={3} defaultSize="25%" minSize="15%" maxSize="60%" className="right-sidebar">
              {React.createElement(availablePanels[activeRightTab].component)}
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
