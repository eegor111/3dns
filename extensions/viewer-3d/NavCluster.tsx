import { useState, useRef } from 'react'
import type { RefObject } from 'react'
import type { CameraControls } from '@react-three/drei'
import { Orbit, Move, ZoomIn, Focus, RotateCcw } from 'lucide-react'
import { useStore } from '../../store/useStore'
import { hierarchyData } from '../../store/entityRegistry'
import { findNodeAndPath } from '../../utils/treeUtils'

interface NavClusterProps {
  controlsRef: RefObject<CameraControls | null>
}

export const NavCluster = ({ controlsRef }: NavClusterProps) => {
  const showNavCluster = useStore(s => s.showNavCluster)
  const activeNavAction = useStore(s => s.activeNavAction)
  const setActiveNavAction = useStore(s => s.setActiveNavAction)
  const triggerResetView = useStore(s => s.triggerResetView)

  const [isHovered, setIsHovered] = useState(false)
  const activeDragRef = useRef<'orbit' | 'pan' | 'zoom' | null>(null)

  if (!showNavCluster) return null

  const isInteracting = Boolean(activeNavAction)

  // Drag handlers for Orbit
  const handleOrbitDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    activeDragRef.current = 'orbit'
    setActiveNavAction('orbit')
  }

  // Drag handlers for Pan
  const handlePanDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    activeDragRef.current = 'pan'
    setActiveNavAction('pan')
  }

  // Drag handlers for Zoom
  const handleZoomDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    activeDragRef.current = 'zoom'
    setActiveNavAction('zoom')
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const controls = controlsRef.current
    if (!controls || !activeDragRef.current) return

    if (activeDragRef.current === 'orbit') {
      controls.rotate(-e.movementX * 0.008, -e.movementY * 0.008, true)
    } else if (activeDragRef.current === 'pan') {
      controls.truck(-e.movementX * 0.003, e.movementY * 0.003, true)
    } else if (activeDragRef.current === 'zoom') {
      controls.dolly(-e.movementY * 0.015, true)
    }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (activeDragRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId)
      } catch {
        // Pointer capture release safety
      }
      activeDragRef.current = null
      setActiveNavAction(null)
    }
  }

  // Frame selection handler
  const handleFrameSelection = (e: React.MouseEvent) => {
    e.stopPropagation()
    const selectedId = useStore.getState().selectedNodeId
    if (selectedId) {
      const nodeInfo = findNodeAndPath(hierarchyData, selectedId)
      if (nodeInfo?.node?.center) {
        useStore.getState().setTargetBounds({
          center: nodeInfo.node.center,
          radius: nodeInfo.node.radius || 0.1
        })
        return
      }
    }
    // Default fallback: frame whole body
    useStore.getState().setTargetBounds({
      center: [0, 1.0, 0],
      radius: 0.85
    })
  }

  // Reset view handler
  const handleResetView = (e: React.MouseEvent) => {
    e.stopPropagation()
    triggerResetView()
  }

  const getButtonStyle = (action: 'orbit' | 'pan' | 'zoom' | 'frame' | 'reset') => {
    const isActive = activeNavAction === action
    return {
      width: '28px',
      height: '28px',
      borderRadius: '50%',
      border: isActive ? '1px solid var(--accent-active)' : '1px solid var(--ui-border)',
      backgroundColor: isActive ? 'var(--accent-active)' : 'var(--bg-elevated)',
      color: isActive ? 'var(--text-on-accent)' : 'var(--text-primary)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      cursor: action === 'frame' || action === 'reset' ? 'pointer' : 'grab',
      boxShadow: isActive ? '0 0 10px var(--accent-active)' : '0 2px 6px var(--ui-shadow)',
      transition: 'all 0.15s ease',
      padding: 0
    }
  }

  return (
    <div
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      style={{
        position: 'absolute',
        bottom: '150px',
        right: '16px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '6px',
        zIndex: 15,
        userSelect: 'none',
        opacity: isHovered || isInteracting ? 1.0 : 0.35,
        transition: 'opacity 0.25s ease',
        backgroundColor: 'color-mix(in srgb, var(--bg-shell) 75%, transparent)',
        backdropFilter: 'blur(6px)',
        padding: '6px 5px',
        borderRadius: '16px',
        border: '1px solid var(--ui-border)'
      }}
      title="3D Navigation Cluster (Touchpad & Mouse)"
    >
      {/* 1. Orbit (Click-drag in any direction) */}
      <button
        type="button"
        onPointerDown={handleOrbitDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={getButtonStyle('orbit')}
        title="Orbit / Rotate (Click-drag to rotate in 3D)"
        aria-label="Orbit 3D View"
      >
        <Orbit size={14} />
      </button>

      {/* 2. Pan (Click-drag to pan) */}
      <button
        type="button"
        onPointerDown={handlePanDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={getButtonStyle('pan')}
        title="Pan / Truck (Click-drag to pan camera)"
        aria-label="Pan 3D View"
      >
        <Move size={14} />
      </button>

      {/* 3. Zoom (Click-drag up/down to dolly) */}
      <button
        type="button"
        onPointerDown={handleZoomDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={getButtonStyle('zoom')}
        title="Zoom / Dolly (Click-drag up/down to zoom)"
        aria-label="Zoom 3D View"
      >
        <ZoomIn size={14} />
      </button>

      {/* Divider */}
      <div style={{ width: '16px', height: '1px', backgroundColor: 'var(--ui-border)', margin: '2px 0' }} />

      {/* 4. Frame Selection */}
      <button
        type="button"
        onClick={handleFrameSelection}
        style={getButtonStyle('frame')}
        title="Frame Selection (Fit camera to selection or whole body)"
        aria-label="Frame Selection"
      >
        <Focus size={13} />
      </button>

      {/* 5. Reset View */}
      <button
        type="button"
        onClick={handleResetView}
        style={getButtonStyle('reset')}
        title="Reset View (Return to default anterior position)"
        aria-label="Reset View"
      >
        <RotateCcw size={13} />
      </button>
    </div>
  )
}
