import { useEffect, useRef, useMemo } from 'react'
import cytoscape from 'cytoscape'
import type { Core, EventObject } from 'cytoscape'
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  RotateCcw,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ExternalLink,
  X,
  Activity,
  ShieldCheck,
  FlaskConical
} from 'lucide-react'
import { useCircuitsStore, type CircuitNode, type CircuitStep, type EvidenceGrade } from './circuitsStore'
import { useStore, hoverEntity } from '../../store/useStore'
import { hierarchyData } from '../../store/entityRegistry'
import { findNodeAndPath } from '../../utils/treeUtils'
import { IconButton } from '../../components/controls'
import type { CSSProperties } from 'react'

const overlayStyle: CSSProperties = {
  position: 'absolute',
  backgroundColor: 'color-mix(in srgb, var(--bg-elevated) 92%, transparent)',
  backdropFilter: 'blur(8px)',
  border: '1px solid var(--ui-border)',
  borderRadius: 6,
  boxShadow: '0 4px 12px var(--ui-shadow)',
  zIndex: 10
}

function getGradeBadgeStyle(grade: EvidenceGrade): { bg: string; border: string; text: string; label: string } {
  switch (grade) {
    case 'high':
      return {
        bg: 'color-mix(in srgb, var(--accent-success) 18%, transparent)',
        border: 'var(--accent-success)',
        text: 'var(--accent-success)',
        label: 'HIGH'
      }
    case 'moderate':
      return {
        bg: 'color-mix(in srgb, var(--accent-warning) 18%, transparent)',
        border: 'var(--accent-warning)',
        text: 'var(--accent-warning)',
        label: 'MODERATE'
      }
    case 'low':
    case 'very_low':
      return {
        bg: 'color-mix(in srgb, var(--accent-danger) 18%, transparent)',
        border: 'var(--accent-danger)',
        text: 'var(--accent-danger)',
        label: grade === 'low' ? 'LOW' : 'VERY LOW'
      }
    default:
      return {
        bg: 'var(--bg-secondary)',
        border: 'var(--ui-border)',
        text: 'var(--text-muted)',
        label: 'UNGRADED'
      }
  }
}

export function Circuits2DView() {
  const containerRef = useRef<HTMLDivElement>(null)
  const cyRef = useRef<Core | null>(null)

  const {
    circuit,
    isLoaded,
    loadBaroreflex,
    selectedCircuitNodeId,
    selectedCircuitStepId,
    selectCircuitNode,
    selectCircuitStep,
    activeDisturbanceId,
    currentTickIndex,
    isPlaying,
    startDisturbance,
    stopDisturbance,
    nextTick,
    prevTick,
    setIsPlaying
  } = useCircuitsStore()

  const setSelectedNodeId = useStore(state => state.setSelectedNodeId)
  const setTargetBounds = useStore(state => state.setTargetBounds)
  const markedEntityIds = useStore(state => state.markedEntityIds)

  useEffect(() => {
    loadBaroreflex()
  }, [loadBaroreflex])

  const activeDisturbance = useMemo(() => {
    if (!circuit || !activeDisturbanceId) return null
    return circuit.disturbances?.find(d => d.id === activeDisturbanceId) || null
  }, [circuit, activeDisturbanceId])

  const activeTick = useMemo(() => {
    if (!activeDisturbance || currentTickIndex === null) return null
    return activeDisturbance.ticks[currentTickIndex] || null
  }, [activeDisturbance, currentTickIndex])

  const selectedNode: CircuitNode | null = useMemo(() => {
    if (!circuit || !selectedCircuitNodeId) return null
    return circuit.nodes.find(n => n.id === selectedCircuitNodeId) || null
  }, [circuit, selectedCircuitNodeId])

  const selectedStep: CircuitStep | null = useMemo(() => {
    if (!circuit || !selectedCircuitStepId) return null
    return circuit.steps.find(s => s.id === selectedCircuitStepId) || null
  }, [circuit, selectedCircuitStepId])

  // Build Cytoscape instance
  useEffect(() => {
    if (!containerRef.current || !isLoaded || !circuit) return

    const elements: cytoscape.ElementDefinition[] = []

    circuit.nodes.forEach(n => {
      const roleTag = n.role.toUpperCase()
      const presenceBadge = n.presence === 'mesh' ? '3D' : n.presence === 'marker' ? 'PIN' : '2D'
      elements.push({
        group: 'nodes',
        data: {
          id: n.id,
          label: `${n.shortLabel || n.label}\n[${roleTag} · ${presenceBadge}]`,
          role: n.role,
          presence: n.presence
        },
        position: { x: n.position2D.x, y: n.position2D.y }
      })
    })

    circuit.steps.forEach(s => {
      const txLabel = s.transmitter ? ` · ${s.transmitter}` : ''
      const edgeLabel = `${s.sign === '+' ? '＋' : '－'} (${s.speed}${txLabel})`
      elements.push({
        group: 'edges',
        data: {
          id: s.id,
          source: s.from,
          target: s.to,
          sign: s.sign,
          speed: s.speed,
          grade: s.connection.grade,
          model: s.connection.model,
          label: edgeLabel
        }
      })
    })

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      boxSelectionEnabled: false,
      autounselectify: true,
      layout: {
        name: 'preset',
        fit: true,
        padding: 55
      },
      style: [
        {
          selector: 'node',
          style: {
            shape: 'round-rectangle',
            width: 145,
            height: 44,
            'background-color': '#121926',
            'border-width': 2,
            'border-color': '#38bdf8',
            label: 'data(label)',
            color: '#e2e8f0',
            'font-size': '10px',
            'font-family': 'monospace',
            'text-wrap': 'wrap',
            'text-max-width': '135px',
            'text-valign': 'center',
            'text-halign': 'center',
            'transition-property': 'background-color, border-color, border-width, opacity',
            'transition-duration': 180
          }
        },
        {
          selector: 'node[role = "variable"]',
          style: {
            shape: 'round-octagon',
            width: 175,
            height: 48,
            'background-color': '#1e1b4b',
            'border-color': '#a78bfa',
            'border-width': 2.5,
            'font-weight': 'bold'
          }
        },
        {
          selector: 'node[role = "sensor"]',
          style: {
            'border-color': '#38bdf8'
          }
        },
        {
          selector: 'node[role = "integrator"], node[role = "relay"]',
          style: {
            'border-color': '#f59e0b'
          }
        },
        {
          selector: 'node[role = "effector"]',
          style: {
            'border-color': '#34d399',
            'border-width': 2.5
          }
        },
        {
          selector: 'node[presence = "marker"]',
          style: {
            'border-style': 'dashed'
          }
        },
        {
          selector: 'edge',
          style: {
            'curve-style': 'bezier',
            width: 2.5,
            'line-color': '#22d3ee',
            'target-arrow-color': '#22d3ee',
            'target-arrow-shape': 'triangle',
            'arrow-scale': 1.15,
            label: 'data(label)',
            color: '#94a3b8',
            'font-size': '9px',
            'font-family': 'monospace',
            'text-background-color': '#0b0f17',
            'text-background-opacity': 0.85,
            'text-background-padding': '2px',
            'text-background-shape': 'roundrectangle',
            'transition-property': 'line-color, target-arrow-color, width, opacity',
            'transition-duration': 180
          }
        },
        {
          selector: 'edge[sign = "-"]',
          style: {
            'line-color': '#f43f5e',
            'target-arrow-color': '#f43f5e',
            'target-arrow-shape': 'tee'
          }
        },
        {
          selector: 'edge[grade = "moderate"]',
          style: {
            'line-style': 'dashed'
          }
        },
        {
          selector: 'node.active-selected',
          style: {
            'background-color': '#083344',
            'border-color': '#00ffff',
            'border-width': 3.5,
            color: '#ffffff',
            'z-index': 999
          }
        },
        {
          selector: 'node.topic-lit',
          style: {
            'background-color': '#164e63',
            'border-color': '#38bdf8',
            'border-width': 3.5,
            color: '#ffffff',
            'z-index': 990
          }
        },
        {
          selector: 'edge.active-selected',
          style: {
            width: 4.5,
            'line-color': '#ffd700',
            'target-arrow-color': '#ffd700',
            color: '#ffd700',
            'z-index': 999
          }
        },
        {
          selector: 'node.tick-up',
          style: {
            'background-color': '#064e3b',
            'border-color': '#34d399',
            'border-width': 3.5
          }
        },
        {
          selector: 'node.tick-down',
          style: {
            'background-color': '#4c0519',
            'border-color': '#fb7185',
            'border-width': 3.5
          }
        },
        {
          selector: 'node.tick-restored',
          style: {
            'background-color': '#1e3a8a',
            'border-color': '#60a5fa',
            'border-width': 3.5
          }
        },
        {
          selector: 'edge.tick-active',
          style: {
            width: 4.5,
            'line-color': '#ffd700',
            'target-arrow-color': '#ffd700',
            color: '#ffffff',
            'z-index': 900
          }
        },
        {
          selector: '.dimmed',
          style: {
            opacity: 0.28
          }
        }
      ]
    })

    cyRef.current = cy

    cy.on('tap', 'node', (evt: EventObject) => {
      const nodeId = evt.target.id()
      selectCircuitNode(nodeId)
      const cNode = circuit.nodes.find(n => n.id === nodeId)
      if (!cNode) return

      // Frame or select in 3D if it has a mesh or marker
      const primaryEntityId = cNode.entityIds?.[0] || cNode.hostEntityIds?.[0] || null
      if (primaryEntityId) {
        setSelectedNodeId(primaryEntityId)
        if (cNode.markerPositions?.[0]) {
          setTargetBounds({
            center: cNode.markerPositions[0],
            radius: 0.04
          })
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
    })

    cy.on('tap', 'edge', (evt: EventObject) => {
      const stepId = evt.target.id()
      selectCircuitStep(stepId)
    })

    cy.on('mouseover', 'node', (evt: EventObject) => {
      const nodeId = evt.target.id()
      const cNode = circuit.nodes.find(n => n.id === nodeId)
      const primaryEntityId = cNode?.entityIds?.[0] || cNode?.hostEntityIds?.[0] || null
      hoverEntity(primaryEntityId)
    })

    cy.on('mouseout', 'node', () => {
      hoverEntity(null)
    })

    cy.on('tap', (evt: EventObject) => {
      if (evt.target === cy) {
        selectCircuitNode(null)
        selectCircuitStep(null)
      }
    })

    const resizeObserver = new ResizeObserver(() => {
      if (cyRef.current) {
        cyRef.current.resize()
      }
    })
    resizeObserver.observe(containerRef.current)

    return () => {
      resizeObserver.disconnect()
      cy.destroy()
      cyRef.current = null
    }
  }, [isLoaded, circuit, selectCircuitNode, selectCircuitStep, setSelectedNodeId, setTargetBounds])

  // Sync visual selection and disturbance tick classes on the Cytoscape graph
  useEffect(() => {
    const cy = cyRef.current
    if (!cy || !circuit) return

    cy.batch(() => {
      cy.elements().removeClass('active-selected topic-lit tick-up tick-down tick-restored tick-active dimmed')

      // Reset labels to default
      circuit.nodes.forEach(n => {
        const roleTag = n.role.toUpperCase()
        const presenceBadge = n.presence === 'mesh' ? '3D' : n.presence === 'marker' ? 'PIN' : '2D'
        const stateTag = activeTick?.nodeStates?.[n.id]
        const arrow =
          stateTag === 'up' ? ' ↑ RISES' :
          stateTag === 'down' ? ' ↓ DROPS' :
          stateTag === 'restored' ? ' ✓ RESTORED' : ''
        const el = cy.getElementById(n.id)
        if (el.length > 0) {
          el.data('label', `${n.shortLabel || n.label}${arrow}\n[${roleTag} · ${presenceBadge}]`)
        }
      })

      // Light up nodes whose atlas entities are currently marked / topic-lit
      if (markedEntityIds && markedEntityIds.length > 0) {
        const markedSet = new Set(markedEntityIds)
        circuit.nodes.forEach(n => {
          const entities = [...(n.entityIds || []), ...(n.hostEntityIds || [])]
          if (entities.some(id => markedSet.has(id))) {
            const el = cy.getElementById(n.id)
            if (el.length > 0) {
              el.addClass('topic-lit')
            }
          }
        })
      }

      if (activeTick) {
        cy.elements().addClass('dimmed')
        activeTick.activeNodeIds.forEach(id => {
          cy.getElementById(id).removeClass('dimmed')
        })
        Object.entries(activeTick.nodeStates).forEach(([id, state]) => {
          const el = cy.getElementById(id)
          el.removeClass('dimmed')
          if (state === 'up') el.addClass('tick-up')
          else if (state === 'down') el.addClass('tick-down')
          else if (state === 'restored') el.addClass('tick-restored')
        })
        activeTick.activeStepIds.forEach(stepId => {
          const edge = cy.getElementById(stepId)
          edge.removeClass('dimmed').addClass('tick-active')
          edge.connectedNodes().removeClass('dimmed')
        })
      }

      if (selectedCircuitNodeId) {
        const el = cy.getElementById(selectedCircuitNodeId)
        el.removeClass('dimmed').addClass('active-selected')
      }

      if (selectedCircuitStepId) {
        const edge = cy.getElementById(selectedCircuitStepId)
        edge.removeClass('dimmed').addClass('active-selected')
        edge.connectedNodes().removeClass('dimmed').addClass('active-selected')
      }
    })
  }, [circuit, selectedCircuitNodeId, selectedCircuitStepId, activeTick, markedEntityIds])

  const handleZoomIn = () => cyRef.current?.zoom(cyRef.current.zoom() * 1.25)
  const handleZoomOut = () => cyRef.current?.zoom(cyRef.current.zoom() * 0.8)
  const handleFit = () => cyRef.current?.fit(undefined, 55)
  const handleReset = () => {
    if (!cyRef.current || !circuit) return
    cyRef.current.batch(() => {
      circuit.nodes.forEach(n => {
        cyRef.current?.getElementById(n.id).position(n.position2D)
      })
    })
    cyRef.current.fit(undefined, 55)
  }

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', backgroundColor: 'var(--bg-primary)', overflow: 'hidden' }}>
      {/* Cytoscape 2D Graph Container */}
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />

      {/* Top-Left Header & Disturbance Stepping Bar */}
      {circuit && (
        <div style={{ ...overlayStyle, top: 12, left: 12, padding: '8px 12px', maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Activity size={14} style={{ color: 'var(--accent-selection)' }} />
              <span style={{ fontWeight: 600, fontSize: '13px', color: 'var(--text-strong)' }}>{circuit.name}</span>
              <span style={{
                fontSize: '10px',
                padding: '1px 6px',
                borderRadius: 4,
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid var(--ui-border)',
                color: 'var(--text-secondary)',
                textTransform: 'uppercase'
              }}>
                {circuit.kind}
              </span>
            </div>
          </div>

          {/* Disturbance Controls */}
          {circuit.disturbances && circuit.disturbances.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: '1px solid var(--ui-border)', paddingTop: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Push disturbance:</span>
                {circuit.disturbances.map(d => {
                  const isActive = activeDisturbanceId === d.id && currentTickIndex !== null
                  return (
                    <button
                      key={d.id}
                      onClick={() => startDisturbance(d.id)}
                      style={{
                        fontSize: '11px',
                        padding: '3px 8px',
                        borderRadius: 4,
                        cursor: 'pointer',
                        border: `1px solid ${isActive ? 'var(--accent-selection)' : 'var(--ui-border)'}`,
                        backgroundColor: isActive ? 'var(--bg-hover)' : 'var(--bg-secondary)',
                        color: isActive ? 'var(--accent-selection)' : 'var(--text-primary)'
                      }}
                    >
                      {d.label}
                    </button>
                  )
                })}
              </div>

              {activeTick && activeDisturbance && (
                <div style={{
                  backgroundColor: 'var(--bg-secondary)',
                  border: '1px solid var(--ui-border)',
                  borderRadius: 4,
                  padding: '6px 8px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--accent-selection)' }}>
                      {activeTick.label}
                    </span>
                    <span style={{ fontSize: '10px', fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                      {activeTick.timeLabel}
                    </span>
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                    {activeTick.description}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <IconButton icon={SkipBack} label="Previous step" onTrigger={prevTick} />
                      <IconButton
                        icon={isPlaying ? Pause : Play}
                        label={isPlaying ? 'Pause' : 'Play'}
                        onTrigger={() => setIsPlaying(!isPlaying)}
                      />
                      <IconButton icon={SkipForward} label="Next step" onTrigger={nextTick} />
                    </div>
                    <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                      Step {(currentTickIndex ?? 0) + 1} / {activeDisturbance.ticks.length}
                    </div>
                    <button
                      onClick={stopDisturbance}
                      style={{
                        fontSize: '10px',
                        padding: '2px 6px',
                        borderRadius: 3,
                        border: '1px solid var(--ui-border)',
                        background: 'transparent',
                        color: 'var(--text-secondary)',
                        cursor: 'pointer'
                      }}
                    >
                      Reset to rest
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Top-Right View Controls */}
      <div style={{ ...overlayStyle, top: 12, right: 12, display: 'flex', alignItems: 'center', gap: 2, padding: 3 }}>
        <IconButton icon={ZoomIn} label="Zoom in" onTrigger={handleZoomIn} />
        <IconButton icon={ZoomOut} label="Zoom out" onTrigger={handleZoomOut} />
        <IconButton icon={Maximize2} label="Fit to view" onTrigger={handleFit} />
        <IconButton icon={RotateCcw} label="Reset layout" onTrigger={handleReset} />
      </div>

      {/* Selected Step / Node Evidence Drawer (Right / Bottom-Right Overlay) */}
      {(selectedStep || selectedNode) && circuit && (
        <div
          style={{
            ...overlayStyle,
            top: 56,
            right: 12,
            width: 340,
            maxHeight: 'calc(100% - 110px)',
            overflowY: 'auto',
            padding: '12px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
            <div>
              <div style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.6px', color: 'var(--text-muted)' }}>
                {selectedStep ? `Circuit Step · ${selectedStep.channel} (${selectedStep.speed})` : `Circuit Node · ${selectedNode?.role}`}
              </div>
              <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-strong)', marginTop: 2 }}>
                {selectedStep
                  ? `${circuit.nodes.find(n => n.id === selectedStep.from)?.shortLabel || selectedStep.from} ${selectedStep.sign === '+' ? '→ (+)' : '⊣ (−)'} ${circuit.nodes.find(n => n.id === selectedStep.to)?.shortLabel || selectedStep.to}`
                  : selectedNode?.label}
              </div>
              {selectedNode?.latinLabel && (
                <div style={{ fontSize: '11px', fontStyle: 'italic', color: 'var(--text-secondary)' }}>
                  {selectedNode.latinLabel}
                </div>
              )}
            </div>
            <IconButton
              icon={X}
              label="Close"
              onTrigger={() => {
                selectCircuitNode(null)
                selectCircuitStep(null)
              }}
            />
          </div>

          {selectedStep && (
            <>
              <div style={{ fontSize: '12px', color: 'var(--text-primary)', lineHeight: 1.45 }}>
                {selectedStep.statement}
              </div>

              {(selectedStep.transmitter || selectedStep.receptor || selectedStep.speedDetail) && (
                <div style={{
                  backgroundColor: 'var(--bg-secondary)',
                  border: '1px solid var(--ui-border)',
                  borderRadius: 4,
                  padding: '6px 8px',
                  fontSize: '11px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3
                }}>
                  {selectedStep.speedDetail && (
                    <div><span style={{ color: 'var(--text-muted)' }}>Timing:</span> {selectedStep.speedDetail}</div>
                  )}
                  {selectedStep.transmitter && (
                    <div><span style={{ color: 'var(--text-muted)' }}>Transmitter:</span> {selectedStep.transmitter}</div>
                  )}
                  {selectedStep.receptor && (
                    <div><span style={{ color: 'var(--text-muted)' }}>Receptor:</span> {selectedStep.receptor}</div>
                  )}
                </div>
              )}

              {/* Evidence Grades */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.6px', color: 'var(--text-muted)' }}>
                  Evidence Ladder (Adapted GRADE)
                </div>

                {(['connection', 'association'] as const).map(key => {
                  const ev = selectedStep[key]
                  const badge = getGradeBadgeStyle(ev.grade)
                  const isHuman = ev.model === 'human'
                  return (
                    <div
                      key={key}
                      style={{
                        backgroundColor: 'var(--bg-secondary)',
                        border: '1px solid var(--ui-border)',
                        borderRadius: 4,
                        padding: '6px 8px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <span style={{ fontSize: '11px', fontWeight: 600, textTransform: 'capitalize', color: 'var(--text-primary)' }}>
                          {key}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <span
                            style={{
                              fontSize: '9px',
                              padding: '1px 5px',
                              borderRadius: 3,
                              backgroundColor: badge.bg,
                              border: `1px solid ${badge.border}`,
                              color: badge.text,
                              fontWeight: 600
                            }}
                          >
                            {badge.label}
                          </span>
                          <span
                            style={{
                              fontSize: '9px',
                              padding: '1px 5px',
                              borderRadius: 3,
                              backgroundColor: 'var(--bg-elevated)',
                              border: '1px solid var(--ui-border)',
                              color: 'var(--text-secondary)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 3
                            }}
                          >
                            {isHuman ? <ShieldCheck size={10} /> : <FlaskConical size={10} />}
                            {ev.model === 'human' ? 'Human' : ev.model === 'animal_homology' ? 'Animal homology' : 'Human + Animal'}
                          </span>
                        </div>
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                        {ev.basis}
                      </div>
                    </div>
                  )
                })}
              </div>

              {selectedStep.justification && (
                <div style={{ fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                  <strong style={{ color: 'var(--text-primary)' }}>Why this grade: </strong>
                  {selectedStep.justification}
                </div>
              )}

              {/* Sources */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.6px', color: 'var(--text-muted)' }}>
                  Sources ({selectedStep.sources.length})
                </div>
                {selectedStep.sources.map(srcId => {
                  const src = circuit.sources[srcId]
                  if (!src) return null
                  return (
                    <div
                      key={src.id}
                      style={{
                        backgroundColor: 'var(--bg-secondary)',
                        border: '1px solid var(--ui-border)',
                        borderRadius: 4,
                        padding: '6px 8px',
                        fontSize: '11px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 3
                      }}
                    >
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{src.title}</div>
                      <div style={{ color: 'var(--text-secondary)' }}>
                        {src.authors} ({src.year}) · <span style={{ textTransform: 'replace' }}>{src.kind.replace('_', ' ')}</span>
                      </div>
                      {src.excerpt && (
                        <blockquote style={{
                          margin: '4px 0 0 0',
                          paddingLeft: 8,
                          borderLeft: '2px solid var(--accent-selection)',
                          color: 'var(--text-secondary)',
                          fontStyle: 'italic'
                        }}>
                          "{src.excerpt}"
                          {src.license && <div style={{ fontStyle: 'normal', fontSize: '10px', color: 'var(--text-muted)', marginTop: 2 }}>License: {src.license}</div>}
                        </blockquote>
                      )}
                      {src.url && (
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            color: 'var(--accent-selection)',
                            textDecoration: 'none',
                            marginTop: 2,
                            fontSize: '11px'
                          }}
                        >
                          Open source <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                  )
                })}
              </div>
            </>
          )}

          {selectedNode && (
            <>
              <div style={{ fontSize: '12px', color: 'var(--text-primary)', lineHeight: 1.45 }}>
                {selectedNode.description}
              </div>

              <div style={{
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid var(--ui-border)',
                borderRadius: 4,
                padding: '6px 8px',
                fontSize: '11px',
                display: 'flex',
                flexDirection: 'column',
                gap: 4
              }}>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>3D Representation: </span>
                  <strong style={{ color: 'var(--text-primary)' }}>
                    {selectedNode.presence === 'mesh'
                      ? 'Direct 3D Mesh'
                      : selectedNode.presence === 'marker'
                        ? '3D Marker Pin on Host Mesh'
                        : '2D Schematic Only (No single mesh)'}
                  </strong>
                </div>
                {selectedNode.markerNote && (
                  <div style={{ color: 'var(--accent-warning)' }}>{selectedNode.markerNote}</div>
                )}
                {(selectedNode.entityIds || selectedNode.hostEntityIds) && (
                  <div style={{ color: 'var(--text-secondary)' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Atlas IDs: </span>
                    {(selectedNode.entityIds || selectedNode.hostEntityIds)?.join(', ')}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Bottom-Left Legend Strip */}
      <div
        style={{
          ...overlayStyle,
          bottom: 12,
          left: 12,
          padding: '6px 10px',
          fontSize: '11px',
          color: 'var(--text-secondary)',
          display: 'flex',
          gap: 14,
          alignItems: 'center',
          pointerEvents: 'none'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 12, height: 2, backgroundColor: 'var(--accent-selection)', display: 'inline-block' }} />
          Excitatory (+)
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 12, height: 2, backgroundColor: 'var(--accent-danger)', display: 'inline-block' }} />
          Inhibitory (−)
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 12, height: 0, borderTop: '2px dashed var(--text-secondary)', display: 'inline-block' }} />
          Moderate (Animal homology)
        </div>
        <div style={{ color: 'var(--text-muted)' }}>
          Click any node or step arrow to inspect evidence & sources
        </div>
      </div>
    </div>
  )
}
