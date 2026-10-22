import { useEffect, useMemo } from 'react'
import { Html } from '@react-three/drei'
import { useCircuitsStore } from './circuitsStore'
import { useStore } from '../../store/useStore'

export function CircuitsScene() {
  const {
    circuit,
    isLoaded,
    isEnabled,
    loadBaroreflex,
    show3DMarkers,
    showMarkerLabels,
    selectedCircuitNodeId,
    selectedCircuitStepId,
    selectCircuitNode,
    activeDisturbanceId,
    currentTickIndex
  } = useCircuitsStore()

  const setTargetBounds = useStore(state => state.setTargetBounds)
  const setSelectedNodeId = useStore(state => state.setSelectedNodeId)

  useEffect(() => {
    loadBaroreflex()
  }, [loadBaroreflex])

  const markerNodes = useMemo(() => {
    if (!circuit) return []
    return circuit.nodes.filter(n => n.presence === 'marker' && n.markerPositions && n.markerPositions.length > 0)
  }, [circuit])

  const activeStep = useMemo(() => {
    if (!circuit || !selectedCircuitStepId) return null
    return circuit.steps.find(s => s.id === selectedCircuitStepId) || null
  }, [circuit, selectedCircuitStepId])

  const activeTick = useMemo(() => {
    if (!circuit || !activeDisturbanceId || currentTickIndex === null) return null
    const dist = circuit.disturbances?.find(d => d.id === activeDisturbanceId)
    return dist?.ticks[currentTickIndex] || null
  }, [circuit, activeDisturbanceId, currentTickIndex])

  if (!isLoaded || !circuit || !isEnabled || !show3DMarkers) return null

  return (
    <group name="circuits-markers">
      {markerNodes.map(node => {
        const isSelected = selectedCircuitNodeId === node.id ||
          (activeStep && (activeStep.from === node.id || activeStep.to === node.id))
        const isTickActive = activeTick ? activeTick.activeNodeIds.includes(node.id) : false
        const color = isSelected || isTickActive ? '#00FFFF' : '#FFD700'
        const radius = isSelected || isTickActive ? 0.0045 : 0.0032

        return node.markerPositions!.map((pos, idx) => {
          // Only render the label on the first (left/primary) marker of a bilateral pair so labels don't overlap in the brainstem
          const showLabelHere = showMarkerLabels && idx === 0

          return (
            <group key={`${node.id}-${idx}`} position={pos}>
              <mesh
                onClick={(e) => {
                  e.stopPropagation()
                  selectCircuitNode(node.id)
                  if (node.hostEntityIds?.[0]) {
                    setSelectedNodeId(node.hostEntityIds[0])
                  }
                  setTargetBounds({
                    center: pos,
                    radius: 0.035
                  })
                }}
              >
                <sphereGeometry args={[radius, 16, 16]} />
                <meshBasicMaterial color={color} />
              </mesh>
              {/* Subtle outer halo */}
              <mesh>
                <sphereGeometry args={[radius * 1.8, 12, 12]} />
                <meshBasicMaterial color={color} transparent opacity={0.28} depthWrite={false} />
              </mesh>

              {showLabelHere && (
                <Html
                  position={[0, radius * 2.4, 0]}
                  center
                  distanceFactor={0.45}
                  style={{ pointerEvents: 'none', userSelect: 'none' }}
                >
                  <div
                    style={{
                      backgroundColor: 'color-mix(in srgb, var(--bg-elevated) 92%, transparent)',
                      border: `1px solid ${isSelected || isTickActive ? 'var(--accent-selection)' : 'var(--ui-border)'}`,
                      borderRadius: 4,
                      padding: '2px 6px',
                      fontSize: '10px',
                      fontFamily: 'monospace',
                      color: 'var(--text-primary)',
                      whiteSpace: 'nowrap',
                      boxShadow: '0 2px 6px var(--ui-shadow)'
                    }}
                  >
                    <span style={{ fontWeight: 600 }}>{node.shortLabel || node.label}</span>
                    <span style={{ color: 'var(--text-muted)', marginLeft: 4 }}>· approx.</span>
                  </div>
                </Html>
              )}
            </group>
          )
        })
      })}
    </group>
  )
}
