import { useMemo } from 'react'
import { useCircuitsStore } from './circuitsStore'
import { Telemetry, Note } from '../../components/controls'
import { useLayoutStore } from '../../store/layoutStore'
import { hoverEntity } from '../../store/useStore'

export function CircuitsInspectorCard({ entityId }: { entityId: string }) {
  const { circuit, selectCircuitNode, selectCircuitStep } = useCircuitsStore()
  const setActiveCanvasId = useLayoutStore(state => state.activeCanvasId === 'circuits-2d' ? () => {} : state.setActiveCanvasId)

  const matchingNodes = useMemo(() => {
    if (!circuit || !entityId) return []
    return circuit.nodes.filter(
      n => n.entityIds?.includes(entityId) || n.hostEntityIds?.includes(entityId)
    )
  }, [circuit, entityId])

  const relatedSteps = useMemo(() => {
    if (!circuit || matchingNodes.length === 0) return []
    const nodeIds = new Set(matchingNodes.map(n => n.id))
    return circuit.steps.filter(s => nodeIds.has(s.from) || nodeIds.has(s.to))
  }, [circuit, matchingNodes])

  if (!circuit || matchingNodes.length === 0) return null

  return (
    <div>
      <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '8px' }}>
        Loop: <strong style={{ color: 'var(--text-strong)' }}>{circuit.name}</strong>
      </div>
      {matchingNodes.map(node => (
        <div
          key={node.id}
          onMouseEnter={() => hoverEntity(node.entityIds?.[0] || node.hostEntityIds?.[0] || null)}
          onMouseLeave={() => hoverEntity(null)}
          style={{
            padding: '6px 8px',
            borderRadius: 4,
            backgroundColor: 'var(--bg-secondary)',
            border: '1px solid var(--ui-border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            marginBottom: 6
          }}
        >
          <Telemetry
            label="Station"
            value={
              <span
                style={{ cursor: 'pointer', color: 'var(--accent-selection)', fontWeight: 600 }}
                onClick={() => {
                  selectCircuitNode(node.id)
                  setActiveCanvasId('circuits-2d')
                }}
              >
                {node.shortLabel || node.label}
              </span>
            }
          />
          <Telemetry label="Loop role" value={<span style={{ textTransform: 'capitalize' }}>{node.role}</span>} />
          {node.markerNote && (
            <Note>{node.markerNote}</Note>
          )}
          {node.description && (
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
              {node.description}
            </div>
          )}
        </div>
      ))}

      {relatedSteps.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.6px', color: 'var(--text-muted)' }}>
            Connected Steps ({relatedSteps.length})
          </div>
          {relatedSteps.map(step => {
            const fromNode = circuit.nodes.find(n => n.id === step.from)
            const toNode = circuit.nodes.find(n => n.id === step.to)
            return (
              <div
                key={step.id}
                onMouseEnter={() => {
                  const fromNode = circuit.nodes.find(n => n.id === step.from)
                  hoverEntity(fromNode?.entityIds?.[0] || fromNode?.hostEntityIds?.[0] || null)
                }}
                onMouseLeave={() => hoverEntity(null)}
                onClick={() => {
                  selectCircuitStep(step.id)
                  setActiveCanvasId('circuits-2d')
                }}
                style={{
                  padding: '5px 8px',
                  borderRadius: 4,
                  cursor: 'pointer',
                  backgroundColor: 'var(--bg-secondary)',
                  border: '1px solid var(--ui-border)',
                  fontSize: '11px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                    {fromNode?.shortLabel || step.from} {step.sign === '+' ? '→ (+)' : '⊣ (−)'} {toNode?.shortLabel || step.to}
                  </span>
                  <span style={{ fontSize: '9px', textTransform: 'uppercase', color: 'var(--accent-selection)' }}>
                    {step.connection.grade} ({step.connection.model === 'human' ? 'Human' : 'Animal+Human'})
                  </span>
                </div>
                <div style={{ color: 'var(--text-secondary)', fontSize: '10px' }}>
                  {step.statement}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
