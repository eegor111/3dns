import * as THREE from 'three'
import { MeshBVH, acceleratedRaycast, disposeBoundsTree, type SerializedBVH } from 'three-mesh-bvh'
import { createYielder, endTask, perfRecord, startTask, updateTask } from '@core/store'
import type { BvhJob, BvhResult } from './bvh.worker'

/**
 * Background click-index (BVH) builder for loaded meshes.
 *
 * Why: building ~1000 BVHs on the main thread froze the app for ~2 s at load.
 * How: a small pool of Web Workers builds them; the main thread only copies positions (in short
 * slices) and attaches the finished trees. Meshes stay clickable meanwhile: `acceleratedRaycast`
 * falls back to plain (slower) raycasting until a mesh's tree arrives.
 * Progress shows in Core's loading-task card.
 */

const TASK_ID = 'threejs:bvh'
const POOL_SIZE = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 1))

type Pending = { geometry: THREE.BufferGeometry; start: number }

let pool: Worker[] = []
let nextWorker = 0
let nextJobId = 1
const pending = new Map<number, Pending>()
// Geometries already queued or done, so shared or re-mounted geometry is never built twice
const claimed = new WeakSet<THREE.BufferGeometry>()
let total = 0
// Calls still posting jobs (they yield between meshes, so results can arrive before all are sent)
let queuing = 0
let done = 0
let progressTimer: ReturnType<typeof setTimeout> | null = null

function ensurePool(): Worker[] {
  if (pool.length > 0) return pool
  pool = Array.from({ length: POOL_SIZE }, () => {
    const w = new Worker(new URL('./bvh.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<BvhResult>) => onResult(e.data)
    w.onerror = e => console.warn('[bvh] Worker error:', e.message)
    return w
  })
  return pool
}

function onResult(result: BvhResult): void {
  const job = pending.get(result.id)
  pending.delete(result.id)
  if (job) {
    if (result.error || !result.roots) {
      console.warn('[bvh] Build failed, mesh keeps plain raycasting:', result.error)
    } else {
      // Loose type: drei bundles its own three-mesh-bvh copy whose typings also claim `boundsTree`
      const geometry = job.geometry as unknown as { boundsTree?: unknown; disposeBoundsTree?: () => void }
      geometry.boundsTree = MeshBVH.deserialize(
        { version: 1, roots: result.roots, index: null, indirectBuffer: result.indirectBuffer ?? null } as unknown as SerializedBVH,
        job.geometry,
        { setIndex: false }
      )
      geometry.disposeBoundsTree = disposeBoundsTree
      perfRecord('BVH attach (worker round-trip)', job.start)
    }
  }
  done++
  scheduleProgress()
  if (pending.size === 0 && queuing === 0) finish()
}

function scheduleProgress(): void {
  if (progressTimer) return
  progressTimer = setTimeout(() => {
    progressTimer = null
    if (pending.size > 0) updateTask(TASK_ID, { done, total })
  }, 100)
}

function finish(): void {
  endTask(TASK_ID)
  total = 0
  done = 0
  // Idle workers cost memory; a later chunk load starts them again
  for (const w of pool) w.terminate()
  pool = []
}

/** Plain float xyz copy; GLB positions are quantized and interleaved, which workers can't share */
function copyPositions(attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Float32Array {
  const out = new Float32Array(attr.count * 3)
  for (let i = 0, j = 0; i < attr.count; i++, j += 3) {
    out[j] = attr.getX(i)
    out[j + 1] = attr.getY(i)
    out[j + 2] = attr.getZ(i)
  }
  return out
}

/**
 * Queue BVH builds for every mesh in `root` (render helpers that opt out of raycasting are skipped).
 * Safe to call repeatedly: geometry that already has, or is getting, a tree is skipped.
 */
export async function buildBvhInBackground(root: THREE.Object3D, label: string): Promise<void> {
  const meshes: THREE.Mesh[] = []
  root.traverse(obj => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh || mesh.userData.isHullOutline || mesh.userData.isCutGhost) return
    const geometry = mesh.geometry as THREE.BufferGeometry & { boundsTree?: unknown }
    if (mesh.raycast === THREE.Mesh.prototype.raycast) mesh.raycast = acceleratedRaycast
    if (!geometry?.attributes.position || geometry.boundsTree || claimed.has(geometry)) return
    claimed.add(geometry)
    meshes.push(mesh)
  })
  if (meshes.length === 0) return

  const workers = ensurePool()
  total += meshes.length
  if (total === meshes.length) startTask(TASK_ID, 'Building click index', total)
  updateTask(TASK_ID, { done, total, detail: label })

  const yielder = createYielder(6)
  queuing++
  try {
    for (const mesh of meshes) {
      if (yielder.due()) await yielder.yield()
      const geometry = mesh.geometry
      const t = performance.now()
      const position = copyPositions(geometry.attributes.position)
      const index = geometry.index ? (geometry.index.array as Uint16Array | Uint32Array).slice() : null
      const id = nextJobId++
      pending.set(id, { geometry, start: t })
      const job: BvhJob = { id, position, index }
      const transfer: Transferable[] = [position.buffer]
      if (index) transfer.push(index.buffer)
      workers[nextWorker++ % workers.length].postMessage(job, transfer)
      perfRecord('BVH copy positions (main)', t)
    }
  } finally {
    queuing--
    if (pending.size === 0 && queuing === 0) finish()
  }
}
