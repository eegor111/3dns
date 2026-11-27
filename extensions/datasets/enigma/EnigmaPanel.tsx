import { useEffect, useMemo, useState } from 'react'
import { Activity, Compass, CornerUpRight, Eye, Search, Settings, Waypoints } from 'lucide-react'
import { hoverEntity, useLayoutStore, useStore } from '@core/store'
import { ActionGrid, Choice, ControlGroup, IconButton, List, ListItem, Note, Slider, Telemetry, TextField, Toggle } from '@core/ui'
import {
  enigmaNodeBounds,
  enigmaNodeClickTarget,
  enigmaPartners,
  enigmaRegionLabel,
  findEnigmaNode,
  useEnigmaStore,
  type EnigmaNode
} from './enigmaStore'

type RegionFilter = 'all' | 'cortical' | 'subcortical'

const REGION_FILTERS: { value: RegionFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'cortical', label: 'Cortex' },
  { value: 'subcortical', label: 'Subcortical' }
]

/**
 * ENIGMA exploration panel: browse/search the 82 brain regions and inspect structural + functional
 * connections first, with cutoff filtering and 3D overlay controls tucked below.
 */
export function EnigmaPanel() {
  const status = useEnigmaStore(s => s.status)
  const nodes = useEnigmaStore(s => s.nodes)
  const edges = useEnigmaStore(s => s.edges)
  const density = useEnigmaStore(s => s.density)
  const optimalPercentile = useEnigmaStore(s => s.optimalPercentile)
  const percolationPercentile = useEnigmaStore(s => s.percolationPercentile)
  const showIn3D = useEnigmaStore(s => s.showIn3D)
  const showTracts = useEnigmaStore(s => s.showTracts)
  const showNodes = useEnigmaStore(s => s.showNodes)

  const load = useEnigmaStore(s => s.load)
  const setDensity = useEnigmaStore(s => s.setDensity)
  const setShowIn3D = useEnigmaStore(s => s.setShowIn3D)
  const setShowTracts = useEnigmaStore(s => s.setShowTracts)
  const setShowNodes = useEnigmaStore(s => s.setShowNodes)

  const selectedNodeId = useStore(s => s.selectedNodeId)
  const setSelectedNodeId = useStore(s => s.setSelectedNodeId)
  const setTargetBounds = useStore(s => s.setTargetBounds)

  const [query, setQuery] = useState('')
  const [regionFilter, setRegionFilter] = useState<RegionFilter>('all')

  useEffect(() => {
    load()
  }, [load])

  const { rankedRegions, selectedRegion, connectedPartners } = useMemo(() => {
    const degrees = new Map<string, number>()
    for (const e of edges) {
      degrees.set(e.source, (degrees.get(e.source) || 0) + 1)
      degrees.set(e.target, (degrees.get(e.target) || 0) + 1)
    }

    const q = query.trim().toLowerCase()
    const filtered = nodes
      .filter(node => {
        if (regionFilter !== 'all' && node.type !== regionFilter) return false
        if (q && !enigmaRegionLabel(node).toLowerCase().includes(q) && !node.enigma_id.toLowerCase().includes(q)) {
          return false
        }
        return true
      })
      .map(node => ({ node, degree: degrees.get(node.id) || 0 }))
      .sort((a, b) => b.degree - a.degree || enigmaRegionLabel(a.node).localeCompare(enigmaRegionLabel(b.node)))

    const active = findEnigmaNode(nodes, selectedNodeId) ?? null
    const partners = active ? enigmaPartners(active, nodes, edges) : []

    return { rankedRegions: filtered, selectedRegion: active, connectedPartners: partners }
  }, [nodes, edges, selectedNodeId, query, regionFilter])

  const isConnected = density <= percolationPercentile

  const handleSelectRegion = (node: EnigmaNode) => {
    const { targetId, primaryMesh } = enigmaNodeClickTarget(node)
    setSelectedNodeId(targetId)
    if (primaryMesh) {
      setTargetBounds(enigmaNodeBounds(node))
    }
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', fontFamily: 'var(--font-ui)' }}>
      <div
        style={{
          padding: '4px 8px',
          backgroundColor: 'var(--bg-header)',
          borderBottom: '1px solid var(--ui-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px'
        }}
      >
        <h3
          style={{
            margin: 0,
            fontSize: 'var(--text-xs)',
            fontWeight: 'var(--font-weight-medium)',
            textTransform: 'uppercase',
            letterSpacing: '1px',
            color: 'var(--text-secondary)'
          }}
        >
          ENIGMA
        </h3>
        <IconButton
          icon={Settings}
          label="ENIGMA settings"
          onTrigger={() => useLayoutStore.getState().openSettings('enigma')}
        />
      </div>

      <div
        style={{
          padding: '12px 12px 16px',
          overflowY: 'auto',
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'stretch',
          gap: '20px'
        }}
      >
        {status === 'loading' || status === 'idle' ? (
          <Note>Loading ENIGMA dataset…</Note>
        ) : status === 'error' ? (
          <Note>ENIGMA data could not be loaded.</Note>
        ) : (
          <>
            {/* 1. Exploration: Selected region's connections */}
            {selectedRegion && (
              <ControlGroup title="Selected region" icon={Waypoints} tone="selection" aside={`${connectedPartners.length} links`}>
                <Telemetry label="Region" value={enigmaRegionLabel(selectedRegion)} title={enigmaRegionLabel(selectedRegion)} />
                <Telemetry label="Type" value={selectedRegion.type} />
                {connectedPartners.length === 0 ? (
                  <Note>No connections survive at the {density.toFixed(0)}% cutoff.</Note>
                ) : (
                  <List maxHeight={220}>
                    {connectedPartners.map(({ partner, weight, functionalWeight }) => {
                      const { primaryMesh } = enigmaNodeClickTarget(partner)
                      return (
                        <ListItem
                          key={partner.id}
                          title={enigmaRegionLabel(partner)}
                          subtitle={`Structural ${weight.toFixed(1)} · Functional ${functionalWeight.toFixed(2)}`}
                          hint={primaryMesh ? 'Select this region' : 'Not mapped to a loaded 3D mesh'}
                          trailing={<CornerUpRight size={12} />}
                          onClick={() => handleSelectRegion(partner)}
                          onMouseEnter={() => hoverEntity(primaryMesh)}
                          onMouseLeave={() => hoverEntity(null)}
                        />
                      )
                    })}
                  </List>
                )}
              </ControlGroup>
            )}

            {/* 2. Exploration: Browse & search all 82 regions (ranked by hub degree) */}
            <ControlGroup title="Brain regions" icon={Compass} aside={`${rankedRegions.length} of ${nodes.length}`}>
              <div style={{ padding: '4px 0 6px' }}>
                <TextField
                  label="Search ENIGMA regions"
                  type="search"
                  icon={Search}
                  placeholder="Hippocampus, thalamus…"
                  value={query}
                  onChange={setQuery}
                />
              </div>
              <Choice
                layout="segmented"
                options={REGION_FILTERS}
                value={regionFilter}
                onChange={setRegionFilter}
              />
              {rankedRegions.length === 0 ? (
                <Note>No regions match this filter.</Note>
              ) : (
                <List maxHeight={260}>
                  {rankedRegions.map(({ node, degree }) => {
                    const { primaryMesh } = enigmaNodeClickTarget(node)
                    const isSelected = selectedRegion?.id === node.id
                    return (
                      <ListItem
                        key={node.id}
                        title={enigmaRegionLabel(node)}
                        selected={isSelected}
                        trailing={`${degree}`}
                        hint={primaryMesh ? 'Select this region' : 'Not mapped to a loaded 3D mesh'}
                        onClick={() => handleSelectRegion(node)}
                        onMouseEnter={() => hoverEntity(primaryMesh)}
                        onMouseLeave={() => hoverEntity(null)}
                      />
                    )
                  })}
                </List>
              )}
            </ControlGroup>

            {/* 3. Live controls below: Cutoff filtering & 3D overlay */}
            <ControlGroup title="Connection cutoff" icon={Activity}>
              <Slider
                label="Persistence cutoff"
                description="Higher values keep only the strongest, most persistent connections."
                min={0}
                max={99}
                step={0.5}
                unit="%"
                value={density}
                onChange={setDensity}
              />
              <Telemetry label="Active connections" value={edges.length} />
              <Telemetry label="Graph" value={isConnected ? 'Connected' : 'Fragmented'} status={isConnected ? 'ok' : 'warn'} />
              <ActionGrid
                label="Presets"
                columns={2}
                items={[
                  { id: 'full', label: 'Full web', title: '0%', onTrigger: () => setDensity(0) },
                  { id: 'optimal', label: 'Optimal peak', title: `${optimalPercentile.toFixed(1)}%`, onTrigger: () => setDensity(optimalPercentile) },
                  { id: 'bottleneck', label: 'Bottleneck', title: `${percolationPercentile.toFixed(1)}%`, onTrigger: () => setDensity(percolationPercentile) },
                  { id: 'trunk', label: 'Core trunk', title: '95%', onTrigger: () => setDensity(95) }
                ]}
              />
            </ControlGroup>

            <ControlGroup title="3D overlay" icon={Eye}>
              <Toggle
                label="Show in 3D"
                description="Draw ENIGMA connections and region anchors over the 3D scene"
                value={showIn3D}
                onChange={setShowIn3D}
              />
              <Toggle
                label="Tracts"
                description="Structural connection curves between regions"
                value={showTracts}
                disabled={!showIn3D}
                onChange={setShowTracts}
              />
              <Toggle
                label="Region nodes"
                description="Anchor spheres for the 82 Desikan-Killiany regions"
                value={showNodes}
                disabled={!showIn3D}
                onChange={setShowNodes}
              />
            </ControlGroup>
          </>
        )}
      </div>
    </div>
  )
}
