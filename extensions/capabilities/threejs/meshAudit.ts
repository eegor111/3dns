import type * as THREE from 'three'

/**
 * Mesh audit across every loaded model file. Each ModelFile registers its scene here,
 * so the audit covers all files, not just the last one loaded.
 */

const loadedScenes = new Map<string, THREE.Object3D>()

export function registerAuditScene(url: string, scene: THREE.Object3D): () => void {
  loadedScenes.set(url, scene)
  return () => {
    if (loadedScenes.get(url) === scene) loadedScenes.delete(url)
  }
}

export interface MeshAuditRow {
  file: string
  name: string
  nodeId: string
  mapped: boolean
  visible: boolean
  vertices: number
  triangles: number
}

export interface MeshAuditResult {
  files: number
  total: number
  mapped: number
  unmapped: number
  visible: number
  rows: MeshAuditRow[]
}

/** Counts every entity mesh in every loaded file and prints a full table to the browser console */
export function auditMeshes(): MeshAuditResult {
  const rows: MeshAuditRow[] = []
  for (const [url, scene] of loadedScenes) {
    const file = url.split('/').pop() ?? url
    scene.traverse((obj) => {
      const child = obj as THREE.Mesh
      if (!child.isMesh || child.userData.isCutGhost || child.userData.isHullOutline) return
      const geometry = child.geometry
      rows.push({
        file,
        name: child.userData.canonicalId || child.userData.name || child.name || '(unnamed)',
        nodeId: child.userData.nodeId || '(none)',
        mapped: !child.userData.isUnmapped,
        visible: child.visible,
        vertices: geometry?.attributes?.position?.count ?? 0,
        triangles: geometry?.index ? geometry.index.count / 3 : 0
      })
    })
  }
  const unmapped = rows.filter(r => !r.mapped).length
  const result: MeshAuditResult = {
    files: loadedScenes.size,
    total: rows.length,
    mapped: rows.length - unmapped,
    unmapped,
    visible: rows.filter(r => r.visible).length,
    rows
  }
  console.log(`Mesh audit: ${result.files} files, ${result.total} meshes, ${result.mapped} mapped, ${result.unmapped} unmapped (phantom), ${result.visible} visible`)
  console.table(rows)
  return result
}

// Also callable from the browser console
;(globalThis as { __inspectMeshes?: () => MeshAuditResult }).__inspectMeshes = auditMeshes
