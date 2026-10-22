import { useEffect } from 'react'
import { Activity, Play, RotateCcw, Layers } from 'lucide-react'
import { useCircuitsStore } from './circuitsStore'
import { useStore } from '../../store/useStore'
import { useLayoutStore } from '../../store/layoutStore'
import { hierarchyData } from '../../store/entityRegistry'
import { findNodeAndPath } from '../../utils/treeUtils'
import { ControlGroup, Toggle, Telemetry, Note } from '../../components/controls'

export function CircuitsPanel() {
  const {
    circuit,
    isLoaded,
    isLoading,
    error,
    loadBaroreflex,
    isEnabled,
    setIsEnabled,
    isCircuitHighlighted,
    setCircuitHighlighted,
    show3DMarkers,
    setShow3DMarkers,
    showMarkerLabels,
    setShowMarkerLabels,
    selectedCircuitNodeId,
    selectedCircuitStepId,
    selectCircuitNode,
    selectCircuitStep,
    activeDisturbanceId,
    currentTickIndex,
    startDisturbance,
    stopDisturbance
  } = useCircuitsStore()

  const setSelectedNodeId = useStore(state => state.setSelectedNodeId)
  const setTargetBounds = useStore(state => state.setTargetBounds)
  const activeCanvasId = useLayoutStore(state => state.activeCanvasId)
  const setActiveCanvasId = useLayoutStore(state => state.setActiveCanvasId)
  const showBottomPanel = useLayoutStore(state => state.showBottomPanel)
  const setShowBottomPanel = useLayoutStore(state => state.setShowBottomPanel)
  const setActiveBottomTab = useLayoutStore(state => state.setActiveBottomTab)

  useEffect(() => {
    loadBaroreflex()
  }, [loadBaroreflex])

  if (isLoading) {
    return (
      <div style={{ padding: 12 }}>
        <Note>Loading circuit data...</Note>
      </div>
    )
  }

  if (error || !isLoaded || !circuit) {
    return (
      <div style={{ padding: 12 }}>
        <Note>{error || 'No circuit loaded.'}</Note>
      </div>
    )
  }

  const open2DCircuitCanvas = () => {
    setActiveCanvasId('circuits-2d')
  }

  const open2DBottomPanel = () => {
    setShowBottomPanel(true)
    setActiveBottomTab('circuits-2d-panel')
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '6px 8px', backgroundColor: 'var(--bg-header)', borderBottom: '1px solid var(--ui-border)' }}>
        <h3 style={{ margin: 0, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--text-secondary)' }}>
          Circuits
        </h3>
      </div>

      <div style={{ padding: '12px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '18px' }}>
        {/* Active Circuit Header */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-strong)' }}>
              {circuit.name}
            </span>
            <span
              style={{
                fontSize: '10px',
                padding: '1px 6px',
                borderRadius: 4,
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid var(--ui-border)',
                color: 'var(--accent-selection)',
                textTransform: 'uppercase'
              }}
            >
              {circuit.kind}
            </span>
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
            {circuit.summary}
          </div>
        </div>

        {/* Quick View Switchers */}
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            onClick={open2DCircuitCanvas}
            style={{
              flex: 1,
              padding: '6px 8px',
              fontSize: '11px',
              borderRadius: 4,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              border: `1px solid ${activeCanvasId === 'circuits-2d' ? 'var(--accent-selection)' : 'var(--ui-border)'}`,
              backgroundColor: activeCanvasId === 'circuits-2d' ? 'var(--bg-hover)' : 'var(--bg-secondary)',
              color: activeCanvasId === 'circuits-2d' ? 'var(--accent-selection)' : 'var(--text-primary)'
            }}
          >
            <Activity size={13} />
            Open 2D Loop View
          </button>
          <button
            onClick={open2DBottomPanel}
            style={{
              flex: 1,
              padding: '6px 8px',
              fontSize: '11px',
              borderRadius: 4,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              border: `1px solid ${showBottomPanel ? 'var(--accent-selection)' : 'var(--ui-border)'}`,
              backgroundColor: 'var(--bg-secondary)',
              color: 'var(--text-primary)'
            }}
          >
            <Layers size={13} />
            Split 3D + 2D
          </button>
        </div>

        {/* Loop Parameters & 3D Highlight Toggles */}
        <ControlGroup title="Loop & 3D Overlay">
          {circuit.controlledVariable && (
            <Telemetry label="Controlled variable" value={circuit.controlledVariable} />
          )}
          {circuit.setPoint && (
            <Telemetry label="Set point" value={circuit.setPoint} />
          )}
          <Toggle
            label="Circuits"
            description="Highlights and markers in the 3D view"
            value={isEnabled}
            onChange={setIsEnabled}
          />
          <Toggle
            label="Highlight circuit in 3D"
            value={isCircuitHighlighted}
            disabled={!isEnabled}
            onChange={setCircuitHighlighted}
          />
          <Toggle
            label="Show 3D schematic markers"
            value={show3DMarkers}
            disabled={!isEnabled}
            onChange={setShow3DMarkers}
          />
          <Toggle
            label="Show marker labels"
            value={showMarkerLabels}
            disabled={!isEnabled}
            onChange={setShowMarkerLabels}
          />
        </ControlGroup>

        {/* Disturbance Triggers */}
        {circuit.disturbances && circuit.disturbances.length > 0 && (
          <ControlGroup title="Disturbances (Stepping)">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {circuit.disturbances.map(d => {
                const isRunning = activeDisturbanceId === d.id && currentTickIndex !== null
                return (
                  <button
                    key={d.id}
                    onClick={() => startDisturbance(d.id)}
                    style={{
                      textAlign: 'left',
                      padding: '6px 8px',
                      borderRadius: 4,
                      cursor: 'pointer',
                      border: `1px solid ${isRunning ? 'var(--accent-selection)' : 'var(--ui-border)'}`,
                      backgroundColor: isRunning ? 'var(--bg-hover)' : 'var(--bg-secondary)',
                      color: 'var(--text-primary)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '12px', fontWeight: 600, color: isRunning ? 'var(--accent-selection)' : 'var(--text-strong)' }}>
                        {d.label}
                      </span>
                      <Play size={12} style={{ color: 'var(--accent-selection)' }} />
                    </div>
                    <span style={{ fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                      {d.description}
                    </span>
                  </button>
                )
              })}
              {currentTickIndex !== null && (
                <button
                  onClick={stopDisturbance}
                  style={{
                    padding: '4px 8px',
                    fontSize: '11px',
                    borderRadius: 4,
                    cursor: 'pointer',
                    border: '1px solid var(--ui-border)',
                    backgroundColor: 'transparent',
                    color: 'var(--text-secondary)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5
                  }}
                >
                  <RotateCcw size={11} /> Reset to resting state
                </button>
              )}
            </div>
          </ControlGroup>
        )}

        {/* Stations (Nodes) List */}
        <ControlGroup title={`Nodes (${circuit.nodes.length})`}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {circuit.nodes.map(node => {
              const isSelected = selectedCircuitNodeId === node.id
              return (
                <div
                  key={node.id}
                  onClick={() => {
                    selectCircuitNode(isSelected ? null : node.id)
                    const primaryEntityId = node.entityIds?.[0] || node.hostEntityIds?.[0] || null
                    if (!isSelected && primaryEntityId) {
                      setSelectedNodeId(primaryEntityId)
                      if (node.markerPositions?.[0]) {
                        setTargetBounds({ center: node.markerPositions[0], radius: 0.04 })
                      } else {
                        const match = findNodeAndPath(hierarchyData, primaryEntityId)
                        if (match?.node?.center) {
                          setTargetBounds({
                            center: match.node.center,
                            radius: Math.max(match.node.radius || 0.05, 0.035)
                          })
                        }
                      }
                    }
                  }}
                  style={{
                    padding: '5px 8px',
                    borderRadius: 4,
                    cursor: 'pointer',
                    border: `1px solid ${isSelected ? 'var(--accent-selection)' : 'var(--ui-border)'}`,
                    backgroundColor: isSelected ? 'var(--bg-hover)' : 'var(--bg-secondary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                    <span style={{ fontSize: '12px', color: isSelected ? 'var(--accent-selection)' : 'var(--text-primary)', fontWeight: isSelected ? 600 : 400 }}>
                      {node.shortLabel || node.label}
                    </span>
                    <span style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'capitalize' }}>
                      {node.role}
                    </span>
                  </div>
                  <span
                    style={{
                      fontSize: '9px',
                      padding: '1px 5px',
                      borderRadius: 3,
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--ui-border)',
                      color: node.presence === 'mesh' ? 'var(--accent-selection)' : node.presence === 'marker' ? 'var(--accent-warning)' : 'var(--text-muted)'
                    }}
                  >
                    {node.presence === 'mesh' ? '3D MESH' : node.presence === 'marker' ? '3D MARKER' : '2D ONLY'}
                  </span>
                </div>
              )
            })}
          </div>
        </ControlGroup>

        {/* Steps (Evidence Ladder) List */}
        <ControlGroup title={`Graded Steps (${circuit.steps.length})`}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {circuit.steps.map(step => {
              const isSelected = selectedCircuitStepId === step.id
              const fromNode = circuit.nodes.find(n => n.id === step.from)
              const toNode = circuit.nodes.find(n => n.id === step.to)
              const isModerate = step.connection.grade === 'moderate'

              return (
                <div
                  key={step.id}
                  onClick={() => selectCircuitStep(isSelected ? null : step.id)}
                  style={{
                    padding: '6px 8px',
                    borderRadius: 4,
                    cursor: 'pointer',
                    border: `1px solid ${isSelected ? 'var(--accent-selection)' : 'var(--ui-border)'}`,
                    backgroundColor: isSelected ? 'var(--bg-hover)' : 'var(--bg-secondary)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ fontSize: '11px', fontWeight: 600, color: isSelected ? 'var(--accent-selection)' : 'var(--text-primary)' }}>
                      {fromNode?.shortLabel || step.from} {step.sign === '+' ? '→ (+)' : '⊣ (−)'} {toNode?.shortLabel || step.to}
                    </span>
                    <span
                      style={{
                        fontSize: '9px',
                        padding: '1px 5px',
                        borderRadius: 3,
                        backgroundColor: 'var(--bg-elevated)',
                        border: `1px solid ${isModerate ? 'var(--accent-warning)' : 'var(--accent-success)'}`,
                        color: isModerate ? 'var(--accent-warning)' : 'var(--accent-success)',
                        fontWeight: 600,
                        textTransform: 'uppercase'
                      }}
                    >
                      {step.connection.grade}
                    </span>
                  </div>
                  <div style={{ fontSize: '10px', color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                    {step.statement}
                  </div>
                </div>
              )
            })}
          </div>
        </ControlGroup>
      </div>
    </div>
  )
}
