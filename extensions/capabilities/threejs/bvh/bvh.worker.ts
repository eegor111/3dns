/// <reference lib="webworker" />
import { BufferAttribute, BufferGeometry } from 'three'
import { MeshBVH, SAH } from 'three-mesh-bvh'

/**
 * Builds click-detection trees (BVH) off the main thread.
 * In: plain float positions + index copy. Out: the serialized tree (roots + indirect buffer).
 * `indirect: true` keeps the triangle order, so the original geometry and its GPU index stay untouched.
 */
export interface BvhJob {
  id: number
  position: Float32Array
  index: Uint16Array | Uint32Array | null
}

export interface BvhResult {
  id: number
  roots?: ArrayBuffer[]
  indirectBuffer?: Uint32Array | Uint16Array | null
  error?: string
}

self.onmessage = (e: MessageEvent<BvhJob>) => {
  const { id, position, index } = e.data
  try {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(position, 3, false))
    if (index) geometry.setIndex(new BufferAttribute(index, 1, false))

    // Same settings drei's <Bvh> used, plus indirect
    const bvh = new MeshBVH(geometry, { strategy: SAH, maxDepth: 40, maxLeafTris: 10, indirect: true })
    const serialized = MeshBVH.serialize(bvh, { cloneBuffers: false })
    const roots = serialized.roots as ArrayBuffer[]
    const indirectBuffer = serialized.indirectBuffer as Uint32Array | Uint16Array | null
    const transfer: Transferable[] = [...roots]
    if (indirectBuffer) transfer.push(indirectBuffer.buffer as ArrayBuffer)
    const result: BvhResult = { id, roots, indirectBuffer }
    ;(self as DedicatedWorkerGlobalScope).postMessage(result, transfer)
  } catch (err) {
    const result: BvhResult = { id, error: err instanceof Error ? err.message : String(err) }
    ;(self as DedicatedWorkerGlobalScope).postMessage(result)
  }
}
