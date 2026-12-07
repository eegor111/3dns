import React, { useEffect, useMemo, useState } from 'react'
import { hoverEntity, loadStatements, useStatementsStore, useStore } from '@core/store'
import { List, ListItem, Note } from '@core/ui'
import {
  useSckanStore,
  sckanHitsForEntity,
  sckanName,
  placeMeshes,
  populationMeshes,
  type SckanHit,
  type SckanPopulation,
  type SckanRole
} from './sckanStore'

const SHOWN = 4

/** Headings, from the selected place's point of view, most asked-about first */
const ROLE_HEADING: [SckanRole, string][] = [
  ['end', 'Nerve fibres that end here'],
  ['senses', 'Sensory endings here (they report back to the spinal cord or brain)'],
  ['start', 'Nerve cells whose cell bodies sit here'],
  ['dendrite', 'Nerve cells that receive input here'],
  ['via', 'Nerve fibres that pass through here']
]

const TRAIT_WORDS: Record<string, string> = {
  'ilxtr:neuron-phenotype-sym-pre': 'sympathetic, before the relay',
  'ilxtr:neuron-phenotype-sym-post': 'sympathetic, after the relay',
  'ilxtr:neuron-phenotype-para-pre': 'parasympathetic, before the relay',
  'ilxtr:neuron-phenotype-para-post': 'parasympathetic, after the relay',
  'ilxtr:EntericPhenotype': "gut's own nervous system",
  'ilxtr:SensoryPhenotype': 'sensory',
  'ilxtr:MotorPhenotype': 'motor'
}

const SPECIES_WORDS: Record<string, string> = {
  'NCBITaxon:9606': 'human',
  'NCBITaxon:10116': 'rat',
  'NCBITaxon:10090': 'mouse',
  'NCBITaxon:9685': 'cat',
  'NCBITaxon:9823': 'pig',
  'NCBITaxon:9615': 'dog',
  'NCBITaxon:10141': 'guinea pig',
  'NCBITaxon:9986': 'rabbit',
  'NCBITaxon:9544': 'rhesus monkey'
}

const isHuman = (p: SckanPopulation) => p.species.includes('NCBITaxon:9606')

/**
 * Plain title, following the signal: "From the superior cervical ganglion to the heart", or for
 * sensory groups "Senses the heart, reports to the nucleus of the solitary tract".
 * Falls back to SCKAN's own label.
 */
function routeTitle(p: SckanPopulation): string {
  const from = p.places.start[0]
  const to = p.places.end[0]
  const sensed = p.places.senses[0]
  if (sensed && (to || from)) return `Senses ${sckanName(sensed)}, reports to ${sckanName(to ?? from)}`
  if (from && to) return `From ${sckanName(from)} to ${sckanName(to)}`
  return p.label
}

function describe(p: SckanPopulation): string {
  const traits = p.traits.map(t => TRAIT_WORDS[t]).filter(Boolean)
  const species = p.species.map(s => SPECIES_WORDS[s] ?? sckanName(s))
  return [traits.join(', '), species.length ? species.join(', ') : 'species not stated'].filter(Boolean).join(' · ')
}

/** One place on a route: hover lights it, click selects it */
const PlaceRow: React.FC<{ place: string; role: string }> = ({ place, role }) => {
  const setSelectedNodeId = useStore(s => s.setSelectedNodeId)
  const { ids, broader } = placeMeshes(place)
  const note = ids.length === 0 ? ' · not in the 3D model' : broader ? ' · shown on a larger part' : ''
  return (
    <ListItem
      title={sckanName(place) + note}
      leading={role}
      hint={place}
      onClick={() => setSelectedNodeId(ids[0] ?? place)}
      onMouseEnter={() => hoverEntity(ids[0] ?? null, ids)}
      onMouseLeave={() => hoverEntity(null)}
    />
  )
}

/**
 * SCKAN: groups of nerve cells that start, pass through or end at the selected place, and the route
 * of each. Hover a group to light its whole route; click it to keep the route lit and list its stops.
 */
export const SckanCard: React.FC<{ entityId: string }> = ({ entityId }) => {
  const status = useSckanStore(s => s.status)
  const revision = useSckanStore(s => s.revision)
  const load = useSckanStore(s => s.load)
  const litId = useSckanStore(s => s.litPopulationId)
  const toggleLit = useSckanStore(s => s.toggleLitPopulation)
  // "Show all" belongs to one selection
  const [expanded, setExpanded] = useState<{ entityId: string; roles: SckanRole[] }>({ entityId: '', roles: [] })

  // Part-of statements from other running sources (UBERON, FMA) let a whole organ find routes to its parts
  const statementsRevision = useStatementsStore(s => s.revision)
  useEffect(() => { void load(); void loadStatements() }, [load])

  const hits = useMemo(
    () => (revision >= 0 && statementsRevision >= 0 ? sckanHitsForEntity(entityId) : []),
    [entityId, revision, statementsRevision]
  )

  if (status === 'loading' || status === 'idle') return <Note>Loading…</Note>
  if (status === 'error') return <Note>SCKAN data could not be loaded.</Note>
  if (hits.length === 0) return null

  const open = expanded.entityId === entityId ? expanded.roles : []
  const lit = hits.find(h => h.pop.id === litId)?.pop

  return (
    <div>
      <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: 6 }}>
        Groups of nerve cells and their routes · hover to light a route, click to keep it lit
      </div>
      {ROLE_HEADING.map(([role, heading]) => {
        const rows: SckanHit[] = hits
          .filter(h => h.role === role)
          .sort((a, b) => Number(isHuman(b.pop)) - Number(isHuman(a.pop)))
        if (rows.length === 0) return null
        const isOpen = open.includes(role)
        const shown = isOpen ? rows : rows.slice(0, SHOWN)
        return (
          <div key={role} style={{ marginBottom: 8 }}>
            <div style={{ fontSize: '12px', color: 'var(--text-strong)', margin: '2px 0' }}>
              {heading} · {rows.length}
            </div>
            <List maxHeight={isOpen ? 320 : undefined}>
              {shown.map(h => {
                const meshes = populationMeshes(h.pop)
                return (
                  <ListItem
                    key={h.pop.id}
                    title={routeTitle(h.pop)}
                    subtitle={describe(h.pop) + (h.finer ? ` · at ${sckanName(h.place)}` : '')}
                    selected={h.pop.id === litId}
                    hint={h.pop.label}
                    onClick={() => toggleLit(h.pop.id)}
                    onMouseEnter={() => hoverEntity(meshes[0] ?? null, meshes)}
                    onMouseLeave={() => hoverEntity(null)}
                  />
                )
              })}
            </List>
            {rows.length > SHOWN && (
              <button
                type="button"
                onClick={() => setExpanded({ entityId, roles: isOpen ? open.filter(r => r !== role) : [...open, role] })}
                style={{ background: 'none', border: 'none', padding: '4px 0 0', cursor: 'pointer', color: 'var(--text-interactive)', fontSize: '12px' }}
              >
                {isOpen ? 'Show fewer' : `Show all ${rows.length}`}
              </button>
            )}
          </div>
        )
      })}

      {lit && (
        <div style={{ marginTop: 6 }}>
          <div style={{ fontSize: '12px', color: 'var(--text-strong)', margin: '2px 0' }}>
            Route of the lit group
          </div>
          <List maxHeight={240}>
            {lit.places.start.map(p => <PlaceRow key={`s${p}`} place={p} role="starts" />)}
            {lit.places.dendrite.map(p => <PlaceRow key={`d${p}`} place={p} role="input" />)}
            {lit.places.via.map(p => <PlaceRow key={`v${p}`} place={p} role="via" />)}
            {lit.places.end.map(p => <PlaceRow key={`e${p}`} place={p} role="ends" />)}
            {lit.places.senses.map(p => <PlaceRow key={`x${p}`} place={p} role="senses" />)}
          </List>
          <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: 4 }}>
            SCKAN's description: {lit.label}
            {lit.refs.length > 0 && ` · ${lit.refs.length} paper${lit.refs.length > 1 ? 's' : ''}: ${lit.refs.slice(0, 3).join(', ')}`}
          </div>
          <button
            type="button"
            onClick={() => toggleLit(null)}
            style={{ background: 'none', border: 'none', padding: '6px 0', cursor: 'pointer', color: 'var(--text-interactive)', fontSize: 'var(--text-xs)' }}
          >
            Clear highlight
          </button>
        </div>
      )}

      <Note>
        Connectivity from SCKAN (NIH SPARC), CC BY 4.0; terms from InterLex (SciCrunch) and UBERON.
        Curated by experts from the literature; some groups are described only in animals. The order of
        the "via" stops is not shown yet.
      </Note>
    </div>
  )
}
