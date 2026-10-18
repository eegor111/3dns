import type { ElementDefinition } from 'cytoscape'
import type { ConnectomeNode, ConnectomeEdge } from '../connectomeStore'

export interface CytoscapeConnectomePayload {
  elements: ElementDefinition[]
  degreesMap: Map<string, number>
}

/**
 * Transforms 3DNS Connectome nodes and edges into Cytoscape ElementDefinition objects.
 * Computes 2D axial projections from 3D anatomical centers and calculates degree centrality.
 */
export function buildCytoscapeElements(
  nodes: ConnectomeNode[],
  edges: ConnectomeEdge[]
): CytoscapeConnectomePayload {
  const degreesMap = new Map<string, number>()

  edges.forEach(e => {
    degreesMap.set(e.source, (degreesMap.get(e.source) || 0) + 1)
    degreesMap.set(e.target, (degreesMap.get(e.target) || 0) + 1)
  })

  const elements: ElementDefinition[] = []

  // Add Nodes
  nodes.forEach(n => {
    const degree = degreesMap.get(n.id) || 0
    // Axial Projection: lateral X * 1200, anterior/posterior -Z * 1200
    const posX = n.center ? n.center[0] * 1200 : 0
    const posY = n.center ? -n.center[2] * 1200 : 0

    elements.push({
      group: 'nodes',
      data: {
        id: n.id,
        label: n.label,
        type: n.type,
        hemisphere: n.hemisphere,
        mesh_id: n.mesh_id,
        degree,
        center: n.center,
        radius: n.radius,
        enigma_id: n.enigma_id
      },
      position: { x: posX, y: posY }
    })
  })

  // Add Edges
  edges.forEach(e => {
    elements.push({
      group: 'edges',
      data: {
        id: e.id,
        source: e.source,
        target: e.target,
        weight: e.structural_weight,
        functional_weight: e.functional_weight,
        persistence: e.persistence,
        type: e.type
      }
    })
  })

  return { elements, degreesMap }
}
