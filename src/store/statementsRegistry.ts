import { create } from 'zustand'
import { trackTask } from './taskRegistry'
import { createYielder } from '../utils/yieldToMain'
import { getBaseId, getEquivalentIds } from './crosswalkRegistry'

/**
 * Domain-blind index of sourced 1-hop statements (ADR 0016, 0018).
 *
 * Extensions declare the `statements.tsv` files they publish (`ExtensionManifest.statements`).
 * While an extension runs, its files are registered here; nothing is fetched until a consumer calls
 * `loadStatements()`. Lookups go through Core's crosswalk, so asking about any ID also finds rows
 * written with an exactly equivalent ID from another source. Verbs are read from Core's shared
 * verb list (`public/data/relations/relations.json`) for plain two-way wording.
 *
 * Columns are read by header name (docs/BUNDLES.md §5); unknown extra columns are ignored.
 */

/** A statements file an extension publishes (tab-separated, header row, BUNDLES.md §5 columns). */
export interface StatementSource {
  /** Full URL, e.g. `${import.meta.env.BASE_URL}data/fma/statements.tsv` */
  url: string
}

/** One sourced claim: subject · predicate · object, with its provenance and optional measurement. */
export interface Statement {
  subject: string
  predicate: string
  object: string
  sourcePredicate: string
  knowledgeLevel: string
  source: string
  value?: string
  unit?: string
  n?: string
  reference?: string
}

/** A verb from Core's shared list. */
export interface RelationInfo {
  id: string
  label: string
  forward: string | null
  backward: string | null
  symmetric: boolean
  group: string | null
  def?: string
  inverse?: string
  nearest?: { id: string; match: string }
}

/** A statement found for a key, seen from that key's side. */
export interface StatementHit {
  statement: Statement
  /** `out`: the key is the subject. `in`: the key is the object (read with the backward wording). */
  direction: 'out' | 'in'
  /** The ID on the other end */
  otherId: string
  /** The ID that matched (the asked key or an exact equivalent / unsided base) */
  matchedId: string
  /** Extension that published the file */
  extensionId: string
  verb: RelationInfo | null
  /** Plain wording from the asked key's side, e.g. "gets nerves from" */
  wording: string
}

interface LoadedSource {
  extensionId: string
  url: string
  rows: Statement[]
  bySubject: Map<string, number[]>
  byObject: Map<string, number[]>
}

interface StatementsState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  revision: number
}

const RELATIONS_URL = `${import.meta.env.BASE_URL}data/relations/relations.json`

const declared = new Map<string, StatementSource[]>()
const loaded = new Map<string, LoadedSource>() // key: url
const relations = new Map<string, RelationInfo>()
let relationsLoaded = false
let loadPromise: Promise<void> | null = null

export const useStatementsStore = create<StatementsState>(() => ({
  status: 'idle',
  revision: 0
}))

const bump = (status?: StatementsState['status']) =>
  useStatementsStore.setState(s => ({ revision: s.revision + 1, status: status ?? s.status }))

/** Called by Core when an extension starts. Declares files; does not fetch them. */
export function registerStatementSources(sources: StatementSource[], extensionId: string): void {
  declared.set(extensionId, sources)
  if (useStatementsStore.getState().status === 'ready') {
    useStatementsStore.setState({ status: 'idle' })
  }
}

/** Called by Core when an extension stops. Drops its rows so memory is freed. */
export function unregisterStatementSources(extensionId: string): void {
  if (!declared.delete(extensionId)) return
  for (const [url, src] of loaded) {
    if (src.extensionId === extensionId) loaded.delete(url)
  }
  bump()
}

function addIndex(map: Map<string, number[]>, key: string, i: number) {
  const list = map.get(key)
  if (list) list.push(i)
  else map.set(key, [i])
}

async function parseTsv(text: string, extensionId: string, url: string): Promise<LoadedSource> {
  const lines = text.split('\n')
  const header = (lines[0] ?? '').replace(/\r$/, '').split('\t')
  const col = (name: string) => header.indexOf(name)
  const c = {
    subject: col('subject'), predicate: col('predicate'), object: col('object'),
    sourcePredicate: col('source_predicate'), knowledgeLevel: col('knowledge_level'),
    source: col('source'), value: col('value'), unit: col('unit'), n: col('n'),
    reference: col('reference')
  }
  if (c.subject < 0 || c.predicate < 0 || c.object < 0) {
    throw new Error(`${url}: missing subject / predicate / object columns`)
  }
  const pick = (cells: string[], i: number) => (i >= 0 && cells[i] ? cells[i] : undefined)
  const src: LoadedSource = { extensionId, url, rows: [], bySubject: new Map(), byObject: new Map() }
  const yielder = createYielder()
  for (let li = 1; li < lines.length; li++) {
    const line = lines[li].replace(/\r$/, '')
    if (!line) continue
    const cells = line.split('\t')
    const st: Statement = {
      subject: cells[c.subject],
      predicate: cells[c.predicate],
      object: cells[c.object],
      sourcePredicate: pick(cells, c.sourcePredicate) ?? cells[c.predicate],
      knowledgeLevel: pick(cells, c.knowledgeLevel) ?? '',
      source: pick(cells, c.source) ?? extensionId,
      value: pick(cells, c.value),
      unit: pick(cells, c.unit),
      n: pick(cells, c.n),
      reference: pick(cells, c.reference)
    }
    const i = src.rows.push(st) - 1
    addIndex(src.bySubject, st.subject, i)
    addIndex(src.byObject, st.object, i)
    if (yielder.due()) await yielder.yield()
  }
  return src
}

const inflight = new Map<string, Promise<LoadedSource>>()

/** Fetch + index one file once; concurrent callers share the same request. */
async function loadSource(url: string, extensionId: string): Promise<LoadedSource> {
  const have = loaded.get(url)
  if (have) return have
  let pending = inflight.get(url)
  if (!pending) {
    pending = (async () => {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`${url} HTTP ${res.status}`)
      return parseTsv(await res.text(), extensionId, url)
    })()
    inflight.set(url, pending)
  }
  try {
    const src = await pending
    // Keep it only while the extension still runs (it may have stopped while we were loading)
    if (declared.get(extensionId)?.some(s => s.url === url)) loaded.set(url, src)
    return src
  } finally {
    inflight.delete(url)
  }
}

/**
 * Rows of one statements file, loaded once and shared with the index. Lets an extension build its
 * own trees and cards from the same objects instead of fetching and parsing its file a second time.
 */
export async function loadStatementRows(url: string, extensionId: string): Promise<readonly Statement[]> {
  const src = await loadSource(url, extensionId)
  bump()
  return src.rows
}

async function loadRelations() {
  if (relationsLoaded) return
  const res = await fetch(RELATIONS_URL)
  if (!res.ok) throw new Error(`relations.json HTTP ${res.status}`)
  const data = (await res.json()) as { relations?: Record<string, Omit<RelationInfo, 'id'>> }
  relations.clear()
  for (const [id, r] of Object.entries(data.relations ?? {})) relations.set(id, { id, ...r })
  relationsLoaded = true
}

/**
 * Fetch and index every declared file not loaded yet, plus the verb list.
 * Safe to call often; concurrent calls share one load.
 */
export function loadStatements(): Promise<void> {
  if (loadPromise) return loadPromise
  const pending = [...declared.entries()].flatMap(([extensionId, sources]) =>
    sources.filter(s => !loaded.has(s.url)).map(s => ({ extensionId, url: s.url })))
  if (relationsLoaded && pending.length === 0) {
    if (useStatementsStore.getState().status !== 'ready') bump('ready')
    return Promise.resolve()
  }
  useStatementsStore.setState({ status: 'loading' })
  loadPromise = trackTask('core:statements', 'Loading statements', (async () => {
    try {
      await loadRelations()
      for (const { extensionId, url } of pending) {
        await loadSource(url, extensionId)
      }
      bump('ready')
    } catch (err) {
      console.warn('[statements] Failed to load statements:', err)
      bump('error')
    } finally {
      loadPromise = null
    }
  })())
  return loadPromise
}

/** A verb from Core's shared list, or null when unknown / not loaded. */
export function getRelation(id: string): RelationInfo | null {
  return relations.get(id) ?? null
}

/** Plain wording for a verb read from one side ("supplies nerves to" / "gets nerves from"). */
export function describeVerb(predicate: string, direction: 'out' | 'in'): string {
  const r = relations.get(predicate)
  if (!r) return direction === 'out' ? predicate : `(inverse) ${predicate}`
  if (direction === 'out' || r.symmetric) return r.forward ?? r.label
  return r.backward ?? `(inverse) ${r.label}`
}

/**
 * Everything the loaded sources say about `id`, from its side. Resolves exact equivalents through
 * the crosswalk; with `includeBase` a sided key (`….l`) also gets the rows of its unsided base.
 * Call `loadStatements()` first; until then the result is empty.
 */
export function getStatementsAbout(
  id: string | null | undefined,
  opts?: { includeBase?: boolean }
): StatementHit[] {
  if (!id) return []
  const ids = new Set(getEquivalentIds(id))
  if (opts?.includeBase) {
    const base = getBaseId(id)
    if (base) for (const b of getEquivalentIds(base)) ids.add(b)
  }
  const hits: StatementHit[] = []
  for (const src of loaded.values()) {
    for (const matchedId of ids) {
      for (const i of src.bySubject.get(matchedId) ?? []) {
        const st = src.rows[i]
        hits.push({
          statement: st, direction: 'out', otherId: st.object, matchedId,
          extensionId: src.extensionId, verb: relations.get(st.predicate) ?? null,
          wording: describeVerb(st.predicate, 'out')
        })
      }
      for (const i of src.byObject.get(matchedId) ?? []) {
        const st = src.rows[i]
        hits.push({
          statement: st, direction: 'in', otherId: st.subject, matchedId,
          extensionId: src.extensionId, verb: relations.get(st.predicate) ?? null,
          wording: describeVerb(st.predicate, 'in')
        })
      }
    }
  }
  return hits
}

/** Counts per loaded file, for diagnostics. */
export function getStatementsStats(): { extensionId: string; url: string; rows: number }[] {
  return [...loaded.values()].map(s => ({ extensionId: s.extensionId, url: s.url, rows: s.rows.length }))
}

// Dev-only console handle: `await __statements.load(); __statements.about('UBERON:0000948')`
if (import.meta.env.DEV) {
  ;(globalThis as unknown as Record<string, unknown>).__statements = {
    load: loadStatements,
    about: getStatementsAbout,
    stats: getStatementsStats,
    relation: getRelation
  }
}
