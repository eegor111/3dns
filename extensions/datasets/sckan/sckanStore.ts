import { create } from 'zustand'
import {
  getBaseId,
  getEntityIdsByStructure,
  getEquivalentIds,
  getRelatedIds,
  getStatementsAbout,
  loadStatementRows,
  resolveEntityKey,
  trackTask,
  useStore
} from '@core/store'

/**
 * SCKAN extension data (bundles/sckan/). Neuron populations are keys; facts about them are rows in
 * `statements.tsv`, loaded once through Core's statements index and shared with it.
 * Places use native UBERON / InterLex IDs and reach 3D meshes through Core's crosswalk.
 */

const dataUrl = (path: string) => `${import.meta.env.BASE_URL}data/sckan/${path}`
export const SCKAN_STATEMENTS_URL = dataUrl('statements.tsv')

/** What a population does at a place, in plain words */
export type SckanRole = 'end' | 'start' | 'senses' | 'via' | 'dendrite'

const ROLE_OF: Record<string, SckanRole> = {
  hasAxonPresynapticElementIn: 'end',
  hasSomaLocatedIn: 'start',
  hasSomaLocatedInLayer: 'start',
  hasAxonSensorySubcellularElementIn: 'senses',
  hasAxonLocatedIn: 'via',
  hasAxonLeadingToSensorySubcellularElementIn: 'via',
  hasDendriteLocatedIn: 'dendrite'
}

export interface SckanPopulation {
  id: string
  /** SCKAN's own label (often a long sentence or a model code) */
  label: string
  set: string
  species: string[]
  /** Phenotype IDs (sympathetic / parasympathetic, pre / post, sensory, motor, …) */
  traits: string[]
  places: Record<SckanRole, string[]>
  refs: string[]
}

interface KeysFile {
  keys: Record<string, {
    en?: string | null
    set?: string
    species?: string[]
    refs?: string[]
    summaryOf?: string
  }>
  labels?: Record<string, string>
}

interface SckanState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  revision: number
  /** Population whose whole route is lit (markedEntityIds), or null */
  litPopulationId: string | null
  load: () => Promise<void>
  toggleLitPopulation: (id: string | null) => void
}

const populations = new Map<string, SckanPopulation>()
const byPlace = new Map<string, { pop: string; role: SckanRole }[]>()
const names = new Map<string, string>()
let loadPromise: Promise<void> | null = null

const emptyPlaces = (): Record<SckanRole, string[]> => ({ end: [], start: [], senses: [], via: [], dendrite: [] })

export const useSckanStore = create<SckanState>((set, get) => ({
  status: 'idle',
  revision: 0,
  litPopulationId: null,
  load: () => {
    if (get().status === 'ready') return Promise.resolve()
    if (loadPromise) return loadPromise
    set({ status: 'loading' })
    loadPromise = trackTask('sckan:load', 'Loading SCKAN', (async () => {
      try {
        const [keysRes, rows] = await Promise.all([
          fetch(dataUrl('keys.json')),
          loadStatementRows(SCKAN_STATEMENTS_URL, 'sckan')
        ])
        if (!keysRes.ok) throw new Error(`keys.json HTTP ${keysRes.status}`)
        const file = (await keysRes.json()) as KeysFile

        names.clear()
        for (const [id, label] of Object.entries(file.labels ?? {})) names.set(id, label)
        populations.clear()
        for (const [id, k] of Object.entries(file.keys)) {
          if (k.en) names.set(id, k.en)
          // Skip ApiNATOMY "simple" summaries: the detailed model of the same name is shown instead
          if (!k.set || k.summaryOf) continue
          populations.set(id, {
            id, label: k.en ?? id, set: k.set, species: k.species ?? [], traits: [],
            places: emptyPlaces(), refs: k.refs ?? []
          })
        }
        byPlace.clear()
        for (const r of rows) {
          const pop = populations.get(r.subject)
          if (!pop) continue
          const role = ROLE_OF[r.sourcePredicate]
          if (role) {
            pop.places[role].push(r.object)
            const list = byPlace.get(r.object) ?? []
            list.push({ pop: pop.id, role })
            byPlace.set(r.object, list)
          } else if (/Phenotype$/.test(r.sourcePredicate) && r.sourcePredicate !== 'hasForwardConnectionPhenotype') {
            pop.traits.push(r.object)
          }
        }
        set(s => ({ status: 'ready', revision: s.revision + 1 }))
      } catch (err) {
        loadPromise = null
        console.warn('[sckan] Failed to load SCKAN data:', err)
        set({ status: 'error' })
      }
    })())
    return loadPromise
  },
  toggleLitPopulation: (id) => {
    if (!id || get().litPopulationId === id) {
      set({ litPopulationId: null })
      useStore.getState().setMarkedEntityIds([])
      return
    }
    const pop = populations.get(id)
    if (!pop) return
    set({ litPopulationId: id })
    useStore.getState().setMarkedEntityIds(populationMeshes(pop))
  }
}))

/** Display name for any ID SCKAN uses (place, population, phenotype, species) */
export function sckanName(id: string): string {
  return names.get(id) ?? id
}

/** IDs to look for in SCKAN for a selected entity or key: exact equivalents (+ unsided base) */
function idsFor(entityId: string): string[] {
  const key = resolveEntityKey(entityId) ?? entityId
  const ids = new Set(getEquivalentIds(key))
  const base = getBaseId(key)
  if (base) for (const b of getEquivalentIds(base)) ids.add(b)
  return [...ids]
}

/**
 * SCKAN's own finer places (InterLex) that are a kind of the selection, e.g. "T1 paravertebral
 * ganglion" for "sympathetic chain ganglion". Read from the passports this bundle published.
 */
function narrowerSckanPlaces(ids: string[]): string[] {
  const out = new Set<string>()
  for (const id of ids) {
    for (const rel of getRelatedIds(id)) {
      if (rel.source === 'sckan:subClassOf' && rel.id.startsWith('ILX:')) out.add(rel.id)
    }
  }
  return [...out]
}

/**
 * Parts of the selection ("part of" statements from any running source, e.g. UBERON / FMA), a few
 * levels down, so selecting the heart also finds groups that end in its ventricles.
 * Empty when no running extension publishes part-of statements.
 */
function partsOf(ids: string[], depth = 3, cap = 400): string[] {
  const out = new Set<string>()
  let frontier = ids
  for (let level = 0; level < depth && frontier.length && out.size < cap; level++) {
    const next: string[] = []
    for (const id of frontier) {
      for (const hit of getStatementsAbout(id)) {
        if (hit.direction !== 'in' || hit.statement.predicate !== 'BFO:0000050') continue
        for (const eq of getEquivalentIds(hit.otherId)) {
          if (!out.has(eq)) {
            out.add(eq)
            next.push(eq)
          }
        }
      }
    }
    frontier = next
  }
  return [...out]
}

export interface SckanHit {
  pop: SckanPopulation
  role: SckanRole
  /** The SCKAN place that matched (the selection itself, or a finer SCKAN place of it) */
  place: string
  finer: boolean
}

/** Populations that start, pass, end, sense or have dendrites at the selection (or a finer SCKAN place of it) */
export function sckanHitsForEntity(entityId: string | null): SckanHit[] {
  if (!entityId || populations.size === 0) return []
  const exact = idsFor(entityId)
  const parts = partsOf(exact)
  const finer = [...parts, ...narrowerSckanPlaces([...exact, ...parts])]
  const hits: SckanHit[] = []
  const seen = new Set<string>()
  for (const [list, isFiner] of [[exact, false], [finer, true]] as const) {
    for (const place of list) {
      for (const { pop, role } of byPlace.get(place) ?? []) {
        const k = `${pop}|${role}`
        if (seen.has(k)) continue
        seen.add(k)
        hits.push({ pop: populations.get(pop)!, role, place, finer: isFiner })
      }
    }
  }
  return hits
}

export function hasSckanForEntity(entityId: string | null): boolean {
  return sckanHitsForEntity(entityId).length > 0
}

/**
 * 3D meshes for a SCKAN place: the same structure, else the broader UBERON structure an InterLex
 * place is a kind of (`broader: true`, shown as such).
 */
export function placeMeshes(place: string): { ids: string[]; broader: boolean } {
  const direct = getEquivalentIds(place).flatMap(id => getEntityIdsByStructure(id))
  if (direct.length) return { ids: direct, broader: false }
  const viaBroader = getRelatedIds(place)
    .filter(r => r.source === 'sckan:subClassOf' && r.id.startsWith('UBERON:'))
    .flatMap(r => getEquivalentIds(r.id).flatMap(id => getEntityIdsByStructure(id)))
  return { ids: viaBroader, broader: viaBroader.length > 0 }
}

/** Every mesh along a population's route (start, via, end, sensory endings) */
export function populationMeshes(pop: SckanPopulation): string[] {
  const out = new Set<string>()
  for (const role of ['start', 'via', 'end', 'senses', 'dendrite'] as SckanRole[]) {
    for (const place of pop.places[role]) for (const id of placeMeshes(place).ids) out.add(id)
  }
  return [...out]
}
