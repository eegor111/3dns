import { useEffect, useRef, useState, useMemo, useCallback } from 'react'
import cytoscape from 'cytoscape'
import type { Core, EventObject } from 'cytoscape'
import {
  Compass,
  Maximize2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  CircleDot,
  Layers,
  Sparkles
} from 'lucide-react'
import { useConnectomeStore, nodeEntityIds } from './connectomeStore'
import { useStore, hoverEntity } from '../../store/useStore'
import { buildCytoscapeElements } from './utils/cytoscapeAdapter'
import { IconButton } from '../../components/controls'
import type { IconComponent } from '../../types/engine'
import type { CSSProperties } from 'react'

/**
 * Cytoscape accepts 'mapData(...)' strings for numeric style properties, but @types/cytoscape
 * only types some of them that way. This marks a mapData expression as a valid numeric value.
 */
const mapData = (expr: `mapData(${string})`) => expr as unknown as number

type LayoutType = 'axial' | 'concentric' | 'cose' | 'circle'

const LAYOUTS: { id: LayoutType; label: string; icon: IconComponent }[] = [
  { id: 'axial', label: 'Axial anatomical projection', icon: Compass },
  { id: 'concentric', label: 'Concentric hubs (ranked by degree)', icon: CircleDot },
  { id: 'cose', label: 'Physics force-directed layout', icon: Sparkles },
  { id: 'circle', label: 'Circular layout', icon: Layers }
]

/** Floating panels over the graph: translucent elevated surface */
const overlayStyle: CSSProperties = {
  position: 'absolute',
  backgroundColor: 'color-mix(in srgb, var(--bg-elevated) 90%, transparent)',
  backdropFilter: 'blur(8px)',
  border: '1px solid var(--ui-border)',
  borderRadius: 6,
  boxShadow: '0 4px 12px var(--ui-shadow)',
  zIndex: 10
}

export function Connectome2DView() {
  const containerRef = useRef<HTMLDivElement>(null)
  const cyRef = useRef<Core | null>(null)

  const { nodes, activeEdges, density, isLoaded, loadConnectome } = useConnectomeStore()
  const selectedNodeId = useStore(state => state.selectedNodeId)
  const setSelectedNodeId = useStore(state => state.setSelectedNodeId)
  const setTargetBounds = useStore(state => state.setTargetBounds)

  const [activeLayout, setActiveLayout] = useState<LayoutType>('axial')
  const [hoveredNodeInfo, setHoveredNodeInfo] = useState<{
    id: string
    label: string
    type: string
    hemisphere: string
    degree: number
    x: number
    y: number
  } | null>(null)

  // Ensure connectome data is loaded
  useEffect(() => {
    loadConnectome()
  }, [loadConnectome])

  // Map of nodes by id and mesh_id for fast resolution
  const nodeMap = useMemo(() => {
    const map = new Map<string, typeof nodes[0]>()
    nodes.forEach(n => {
      map.set(n.id, n)
      // Regions can share a mesh (e.g. caudal + rostral middle frontal): the first region keeps it
      for (const id of nodeEntityIds(n)) if (!map.has(id)) map.set(id, n)
    })
    return map
  }, [nodes])

  // Run layout on Cytoscape instance
  const runLayout = useCallback((layoutType: LayoutType, cyInstance?: Core) => {
    const cy = cyInstance || cyRef.current
    if (!cy) return

    let layoutOptions: any

    switch (layoutType) {
      case 'axial':
        layoutOptions = {
          name: 'preset',
          positions: (node: any) => node.position(),
          animate: true,
          animationDuration: 400,
          fit: true,
          padding: 40
        }
        break
      case 'concentric':
        layoutOptions = {
          name: 'concentric',
          concentric: (node: any) => node.data('degree') || 0,
          levelWidth: () => 3,
          minNodeSpacing: 35,
          animate: true,
          animationDuration: 500,
          fit: true,
          padding: 40
        }
        break
      case 'cose':
        layoutOptions = {
          name: 'cose',
          animate: true,
          animationDuration: 600,
          randomize: false,
          componentSpacing: 60,
          nodeRepulsion: () => 400000,
          edgeElasticity: () => 100,
          fit: true,
          padding: 40
        }
        break
      case 'circle':
        layoutOptions = {
          name: 'circle',
          animate: true,
          animationDuration: 500,
          fit: true,
          padding: 40
        }
        break
    }

    if (layoutOptions) {
      const l = cy.layout(layoutOptions)
      l.run()
    }
  }, [])

  // Initialize Cytoscape
  useEffect(() => {
    if (!containerRef.current || !isLoaded || nodes.length === 0) return

    const { elements } = buildCytoscapeElements(nodes, activeEdges)

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      boxSelectionEnabled: false,
      autounselectify: false,
      style: [
        // Default Nodes
        {
          selector: 'node',
          style: {
            'background-color': '#101726',
            'border-color': 'data(type) === "subcortical" ? "#FFD700" : "#00FFFF"',
            'border-width': 2,
            'border-opacity': 0.85,
            width: 'mapData(degree, 0, 35, 16, 42)',
            height: 'mapData(degree, 0, 35, 16, 42)',
            label: 'data(label)',
            color: '#B0C4DE',
            'font-size': '10px',
            'font-family': 'monospace',
            'text-valign': 'bottom',
            'text-margin-y': 4,
            'text-max-width': '100px',
            'text-wrap': 'ellipsis',
            'transition-property': 'background-color, border-color, border-width, opacity, width, height',
            'transition-duration': 200 // ms (cytoscape reads bare numbers as ms)
          }
        },
        // Default Edges
        {
          selector: 'edge',
          style: {
            'line-color': '#00FFFF',
            'line-opacity': mapData('mapData(persistence, 0, 100, 0.2, 0.65)'),
            width: 'mapData(persistence, 0, 100, 1, 3.5)',
            'curve-style': 'bezier',
            'transition-property': 'line-color, width, line-opacity, opacity',
            'transition-duration': 200 // ms (cytoscape reads bare numbers as ms)
          }
        },
        // High-Persistence Edges (Rich Club Superhighways)
        {
          selector: 'edge[persistence >= 90]',
          style: {
            'line-color': '#FFD700',
            'line-opacity': 0.75
          }
        },
        // Selected Node Highlight
        {
          selector: 'node.selected',
          style: {
            'background-color': '#00FFFF',
            'border-color': '#FFFFFF',
            'border-width': 3.5,
            color: '#00FFFF',
            'font-weight': 'bold',
            'font-size': '12px',
            'z-index': 999,
            width: 'mapData(degree, 0, 35, 24, 50)',
            height: 'mapData(degree, 0, 35, 24, 50)'
          }
        },
        // Connected Neighbor Nodes
        {
          selector: 'node.neighbor',
          style: {
            'background-color': '#FFD700',
            'border-color': '#FFFFFF',
            'border-width': 2.5,
            color: '#FFD700',
            'font-weight': 'bold',
            'z-index': 888
          }
        },
        // Selected Incident Edges
        {
          selector: 'edge.highlighted-edge',
          style: {
            'line-color': '#FFD700',
            width: 4,
            'line-opacity': 0.95,
            'z-index': 777
          }
        },
        // Dimmed Elements
        {
          selector: '.dimmed',
          style: {
            opacity: 0.12
          }
        }
      ]
    })

    cyRef.current = cy

    // Initial Layout Execution
    runLayout(activeLayout, cy)

    // Node Tap (Selection)
    cy.on('tap', 'node', (evt: EventObject) => {
      const node = evt.target
      const id = node.data('id')
      const meshId = node.data('mesh_id')
      const targetId = meshId || id
      const center = node.data('center')
      const radius = node.data('radius') || 0.04

      setSelectedNodeId(targetId)
      if (center) {
        setTargetBounds({
          center,
          radius: Math.max(radius, 0.03)
        })
      }
    })

    // Background Tap (Deselection)
    cy.on('tap', (evt: EventObject) => {
      if (evt.target === cy) {
        setSelectedNodeId(null)
      }
    })

    // Node Hover Telemetry
    cy.on('mouseover', 'node', (evt: EventObject) => {
      const node = evt.target
      const renderedPos = node.renderedPosition()
      setHoveredNodeInfo({
        id: node.data('id'),
        label: node.data('label'),
        type: node.data('type'),
        hemisphere: node.data('hemisphere'),
        degree: node.data('degree'),
        x: renderedPos.x,
        y: renderedPos.y
      })
      hoverEntity(node.data('mesh_id') || node.data('id'))
    })

    cy.on('mouseout', 'node', () => {
      setHoveredNodeInfo(null)
      hoverEntity(null)
    })

    // Window / Panel Resize Observer
    const resizeObserver = new ResizeObserver(() => {
      if (cyRef.current) {
        cyRef.current.resize()
      }
    })

    if (containerRef.current) {
      resizeObserver.observe(containerRef.current)
    }

    return () => {
      resizeObserver.disconnect()
      cy.destroy()
      cyRef.current = null
    }
  }, [isLoaded, nodes, runLayout, setSelectedNodeId, setTargetBounds])

  // Sync Cytoscape elements when activeEdges change (Density Slider scrubbing)
  useEffect(() => {
    const cy = cyRef.current
    if (!cy || !isLoaded) return

    // Recalculate degree and active edges
    const { elements } = buildCytoscapeElements(nodes, activeEdges)

    cy.batch(() => {
      // Remove old edges and add current active edges
      cy.edges().remove()

      elements.forEach(el => {
        if (el.group === 'edges') {
          cy.add(el)
        } else if (el.group === 'nodes') {
          const existingNode = cy.getElementById(el.data.id!)
          if (existingNode.length > 0) {
            existingNode.data('degree', el.data.degree)
          }
        }
      })
    })
  }, [activeEdges, nodes, isLoaded])

  // Sync Cytoscape highlighting with Blackboard selection (`selectedNodeId`)
  useEffect(() => {
    const cy = cyRef.current
    if (!cy || !isLoaded) return

    cy.batch(() => {
      // Clear previous classes
      cy.elements().removeClass('selected neighbor highlighted-edge dimmed')

      if (!selectedNodeId) return

      // Find selected node by id or mesh_id
      const resolvedNode = nodeMap.get(selectedNodeId)
      const targetId = resolvedNode ? resolvedNode.id : selectedNodeId
      const targetElement = cy.getElementById(targetId)

      if (targetElement.length > 0) {
        // Dim everything
        cy.elements().addClass('dimmed')

        // Highlight selected node
        targetElement.removeClass('dimmed').addClass('selected')

        // Highlight connected edges and neighboring nodes
        const connectedEdges = targetElement.connectedEdges()
        const connectedNodes = connectedEdges.connectedNodes()

        connectedEdges.removeClass('dimmed').addClass('highlighted-edge')
        connectedNodes.removeClass('dimmed').addClass('neighbor')

        // Animate viewport to frame the selected cluster
        cy.animate(
          {
            center: { eles: targetElement },
            zoom: Math.max(cy.zoom(), 1.1)
          },
          { duration: 300 }
        )
      }
    })
  }, [selectedNodeId, isLoaded, nodeMap])

  // Toolbar Actions
  const handleLayoutChange = (type: LayoutType) => {
    setActiveLayout(type)
    runLayout(type)
  }

  const handleZoomIn = () => cyRef.current?.zoom(cyRef.current.zoom() * 1.25)
  const handleZoomOut = () => cyRef.current?.zoom(cyRef.current.zoom() * 0.8)
  const handleFit = () => cyRef.current?.fit(undefined, 35)
  const handleReset = () => {
    runLayout(activeLayout)
  }

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', backgroundColor: 'var(--bg-primary)', overflow: 'hidden' }}>
      {/* Cytoscape DOM Canvas Mount */}
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />

      {/* Floating 2D lens toolbar: layout choice, then view actions */}
      <div style={{ ...overlayStyle, top: 12, right: 12, display: 'flex', alignItems: 'center', gap: 2, padding: 3 }}>
        {LAYOUTS.map(layout => (
          <IconButton
            key={layout.id}
            icon={layout.icon}
            label={layout.label}
            selected={activeLayout === layout.id}
            onTrigger={() => handleLayoutChange(layout.id)}
          />
        ))}
        <div style={{ width: 1, height: 16, backgroundColor: 'var(--ui-border)', margin: '0 4px' }} />
        <IconButton icon={ZoomIn} label="Zoom in" onTrigger={handleZoomIn} />
        <IconButton icon={ZoomOut} label="Zoom out" onTrigger={handleZoomOut} />
        <IconButton icon={Maximize2} label="Fit to view" onTrigger={handleFit} />
        <IconButton icon={RotateCcw} label="Reset layout" onTrigger={handleReset} />
      </div>

      {/* Read-out and legend strip. Legend dots use the graph's data colors. */}
      <div
        style={{
          ...overlayStyle,
          bottom: 12,
          left: 12,
          padding: '6px 10px',
          fontSize: '12px',
          color: 'var(--text-secondary)',
          fontVariantNumeric: 'tabular-nums',
          display: 'flex',
          gap: 14,
          alignItems: 'center',
          pointerEvents: 'none'
        }}
      >
        <div>
          Nodes <span style={{ color: 'var(--text-primary)' }}>{nodes.length}</span>
        </div>
        <div>
          Active tracts <span style={{ color: 'var(--text-primary)' }}>{activeEdges.length}</span>
        </div>
        <div>
          Cutoff <span style={{ color: 'var(--text-primary)' }}>{density.toFixed(1)}%</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: '#FFD700', display: 'inline-block' }} />
          Subcortical
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: '#00FFFF', display: 'inline-block' }} />
          Cortical
        </div>
      </div>

      {/* Interactive Hover Tooltip */}
      {hoveredNodeInfo && (
        <div
          style={{
            position: 'absolute',
            left: hoveredNodeInfo.x + 15,
            top: hoveredNodeInfo.y - 15,
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--ui-border)',
            borderRadius: 4,
            padding: '6px 10px',
            fontSize: '12px',
            color: 'var(--text-secondary)',
            pointerEvents: 'none',
            zIndex: 100,
            boxShadow: '0 4px 12px var(--ui-shadow)'
          }}
        >
          <div style={{ fontWeight: 500, color: 'var(--text-strong)', marginBottom: 2 }}>
            {hoveredNodeInfo.label}
          </div>
          <div style={{ textTransform: 'capitalize' }}>
            {hoveredNodeInfo.type} · {hoveredNodeInfo.hemisphere}
          </div>
          <div>
            {hoveredNodeInfo.degree} pathways
          </div>
        </div>
      )}
    </div>
  )
}
