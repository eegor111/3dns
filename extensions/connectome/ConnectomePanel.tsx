import { useEffect, useMemo, useState } from 'react'
import { Activity, Compass, CornerUpRight, Database, Eye, Network, Route, Search, Zap } from 'lucide-react'
import { useConnectomeStore, nodeEntityIds, type NerveBundle, type StreamerDirection } from './connectomeStore'
import { useStore } from '../../store/useStore'
import { ActionButton, ActionGrid, Choice, ControlGroup, List, ListItem, Note, Slider, Telemetry, TextField, Toggle } from '../../components/controls'

type BodyFilter = 'all' | 'brachial' | 'lumbosacral' | 'thoracic' | 'cranial' | 'visceral'
type ModalityFilter = 'all' | 'motor' | 'sensory' | 'mixed'

const BODY_FILTERS: { value: BodyFilter; label: string }[] = [
  { value: 'all', label: 'All regions' },
  { value: 'brachial', label: 'Arms' },
  { value: 'lumbosacral', label: 'Legs' },
  { value: 'thoracic', label: 'Ribs' },
  { value: 'cranial', label: 'Cranial' },
  { value: 'visceral', label: 'Viscera' }
]

/** Body filter -> bundle.category it keeps */
const BODY_FILTER_CATEGORY: Record<Exclude<BodyFilter, 'all'>, string> = {
  brachial: 'brachial_upper_limb',
  lumbosacral: 'lumbosacral_lower_limb',
  thoracic: 'thoracic_intercostal',
  cranial: 'cranial_peripheral',
  visceral: 'visceral_autonomic'
}

const MODALITY_FILTERS: { value: ModalityFilter; label: string; title?: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'motor', label: 'Motor', title: 'Efferent: brain to muscle' },
  { value: 'sensory', label: 'Sensory', title: 'Afferent: body to brain' },
  { value: 'mixed', label: 'Mixed', title: 'Both directions' }
]

const DIRECTIONS: { value: StreamerDirection; label: string; title: string }[] = [
  { value: 'efferent', label: 'Efferent', title: 'Signals travel outward, from the brain' },
  { value: 'afferent', label: 'Afferent', title: 'Signals travel inward, to the brain' },
  { value: 'bidirectional', label: 'Both', title: 'Signals travel both ways' }
]

/** Small tag in the bundle's own data color (the color encodes the bundle, not UI state) */
const BundleBadge = ({ bundle }: { bundle: NerveBundle }) => (
  <span
    style={{
      padding: '1px 5px',
      borderRadius: '3px',
      fontSize: '10px',
      fontWeight: 600,
      textTransform: 'uppercase',
      color: bundle.color,
      backgroundColor: bundle.color + '22',
      border: `1px solid ${bundle.color}66`
    }}
  >
    {bundle.badge || (bundle.modality ? bundle.modality.toUpperCase() : bundle.type)}
  </span>
)

export function ConnectomePanel() {
  const {
    manifest,
    nodes,
    activeEdges,
    density,
    streamerDirection,
    showTracts,
    nerveBundles,
    activeNerveBundleId,
    showBodyNerves,
    isEnabled,
    isLoading,
    loadConnectome,
    setIsEnabled,
    setDensity,
    setStreamerDirection,
    setShowNodes,
    setShowTracts,
    setActiveNerveBundleId,
    setShowBodyNerves
  } = useConnectomeStore()

  const selectedNodeId = useStore(state => state.selectedNodeId)
  const setSelectedNodeId = useStore(state => state.setSelectedNodeId)
  const setTargetBounds = useStore(state => state.setTargetBounds)
  const [bodyFilter, setBodyFilter] = useState<BodyFilter>('all')
  const [modalityFilter, setModalityFilter] = useState<ModalityFilter>('all')
  const [bodySearch, setBodySearch] = useState('')

  useEffect(() => {
    loadConnectome()
  }, [loadConnectome])

  // Map of nodes by id for quick lookup
  const nodeMap = useMemo(() => {
    const map = new Map<string, typeof nodes[0]>()
    nodes.forEach(n => {
      map.set(n.id, n)
      // Regions can share a mesh (e.g. caudal + rostral middle frontal): the first region keeps it
      for (const id of nodeEntityIds(n)) if (!map.has(id)) map.set(id, n)
    })
    return map
  }, [nodes])

  // Calculate degrees of all nodes at current filtration density
  const { topHubs, selectedConnectomeNode, connectedPartners } = useMemo(() => {
    const degrees = new Map<string, number>()
    activeEdges.forEach(e => {
      degrees.set(e.source, (degrees.get(e.source) || 0) + 1)
      degrees.set(e.target, (degrees.get(e.target) || 0) + 1)
    })

    const hubList = [...nodes]
      .map(n => ({ node: n, degree: degrees.get(n.id) || 0 }))
      .sort((a, b) => b.degree - a.degree)
      .slice(0, 5)

    // Check if the current blackboard selection is a connectome node
    const activeNode = selectedNodeId ? (nodeMap.get(selectedNodeId) || null) : null

    const partners: { partner: typeof nodes[0], weight: number, tractId: string }[] = []
    if (activeNode) {
      activeEdges.forEach(e => {
        if (e.source === activeNode.id) {
          const targetNode = nodeMap.get(e.target)
          if (targetNode) partners.push({ partner: targetNode, weight: e.structural_weight, tractId: e.id })
        } else if (e.target === activeNode.id) {
          const sourceNode = nodeMap.get(e.source)
          if (sourceNode) partners.push({ partner: sourceNode, weight: e.structural_weight, tractId: e.id })
        }
      })
      partners.sort((a, b) => b.weight - a.weight)
    }

    return { topHubs: hubList, selectedConnectomeNode: activeNode, connectedPartners: partners }
  }, [nodes, activeEdges, selectedNodeId, nodeMap])

  const filteredBundles = useMemo(() => {
    const q = bodySearch.trim().toLowerCase()
    return nerveBundles.filter(c => {
      if (q && !c.name.toLowerCase().includes(q) && !c.origin.toLowerCase().includes(q) && !c.terminal.toLowerCase().includes(q)) return false
      if (bodyFilter !== 'all' && c.category !== BODY_FILTER_CATEGORY[bodyFilter]) return false
      if (modalityFilter !== 'all' && c.modality !== modalityFilter) return false
      return true
    })
  }, [nerveBundles, bodySearch, bodyFilter, modalityFilter])

  const optimalPct = manifest?.optimal_percentile || 68.5
  const bottleneckPct = manifest?.percolation_percentile || 75.8
  const isConnected = density <= bottleneckPct

  const handleSelectNode = (n: typeof nodes[0]) => {
    const targetId = n.mesh_id || n.id
    setSelectedNodeId(targetId)
    setTargetBounds({
      center: n.center,
      radius: Math.max(n.radius || 0.03, 0.03)
    })
  }

  const handleSelectBundle = (bundle: NerveBundle) => {
    if (activeNerveBundleId === bundle.id) {
      setActiveNerveBundleId(null)
      return
    }
    setActiveNerveBundleId(bundle.id)
    const targetDir = bundle.direction || (bundle.modality === 'sensory' ? 'afferent' : (bundle.modality === 'mixed' ? 'bidirectional' : 'efferent'))
    setStreamerDirection(targetDir)
    // Auto-frame camera to cover the bundle span
    if (bundle.control_points && bundle.control_points.length >= 2) {
      const pts = bundle.control_points
      const midX = (pts[0][0] + pts[pts.length - 1][0]) * 0.5
      const midY = (pts[0][1] + pts[pts.length - 1][1]) * 0.5
      const midZ = (pts[0][2] + pts[pts.length - 1][2]) * 0.5
      const spanY = Math.abs(pts[0][1] - pts[pts.length - 1][1])
      setTargetBounds({
        center: [midX, midY, midZ],
        radius: Math.max(spanY * 0.65, 0.25)
      })
    }
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '6px 8px', backgroundColor: 'var(--bg-header)', borderBottom: '1px solid var(--ui-border)' }}>
        <h3 style={{ margin: 0, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--text-secondary)' }}>
          Connectome
        </h3>
      </div>

      <div style={{ padding: '12px 12px 16px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '20px' }}>
        {isLoading ? (
          <Note>Loading connectome data…</Note>
        ) : (
          <>
            <ControlGroup title="Display" icon={Eye}>
              <Toggle label="Connectome" description="Tracts, nuclei and nerves in the 3D view" value={isEnabled} onChange={setIsEnabled} />
              <Toggle
                label="Brain connectome"
                description="White-matter tracts and nuclei"
                value={showTracts}
                disabled={!isEnabled}
                onChange={(next) => { setShowTracts(next); setShowNodes(next) }}
              />
              <Toggle label="Peripheral nerves" description="Inferred body nerve pathways" value={showBodyNerves} disabled={!isEnabled} onChange={setShowBodyNerves} />
            </ControlGroup>

            {selectedConnectomeNode && (
              <ControlGroup title="Selected nucleus" icon={Network} tone="selection">
                <Telemetry label="Name" value={selectedConnectomeNode.label} title={selectedConnectomeNode.label} />
                <Telemetry label="Type" value={selectedConnectomeNode.type} />
                <Telemetry label="Pathways at cutoff" value={connectedPartners.length} />
                {connectedPartners.length === 0 ? (
                  <Note>No tracts survive at the {density.toFixed(0)}% cutoff.</Note>
                ) : (
                  <List maxHeight={180}>
                    {connectedPartners.map(({ partner, weight }) => (
                      <ListItem
                        key={partner.id}
                        title={partner.label}
                        hint="Select this region"
                        trailing={<>{weight.toFixed(1)}<CornerUpRight size={12} /></>}
                        onClick={() => handleSelectNode(partner)}
                      />
                    ))}
                  </List>
                )}
              </ControlGroup>
            )}

            <ControlGroup title="Tract density" icon={Activity}>
              <Slider
                label="Density cutoff"
                description="Higher values keep only the most persistent tracts."
                min={0}
                max={99}
                step={0.5}
                unit="%"
                value={density}
                onChange={setDensity}
              />
              <Telemetry label="Active tracts" value={activeEdges.length} />
              <Telemetry label="Network" value={isConnected ? 'Connected' : 'Fragmented'} status={isConnected ? 'ok' : 'warn'} />
              <ActionGrid
                label="Presets"
                columns={2}
                items={[
                  { id: 'full', label: 'Full web', title: '0%', onTrigger: () => setDensity(0) },
                  { id: 'optimal', label: 'Optimal peak', title: `${optimalPct.toFixed(1)}%`, onTrigger: () => setDensity(optimalPct) },
                  { id: 'bottleneck', label: 'Bottleneck', title: `${bottleneckPct.toFixed(1)}%`, onTrigger: () => setDensity(bottleneckPct) },
                  { id: 'trunk', label: 'Core trunk', title: '95%', onTrigger: () => setDensity(95) }
                ]}
              />
            </ControlGroup>

            <ControlGroup title="Signal flow" icon={Zap}>
              <Choice label="Action potential direction" options={DIRECTIONS} value={streamerDirection} onChange={setStreamerDirection} />
            </ControlGroup>

            {nerveBundles.length > 0 && (
              <ControlGroup title="Nerve bundles" icon={Route} aside={`${filteredBundles.length} of ${nerveBundles.length}`}>
                <Choice label="Region" options={BODY_FILTERS} value={bodyFilter} onChange={setBodyFilter} />
                <Choice label="Modality" layout="segmented" options={MODALITY_FILTERS} value={modalityFilter} onChange={setModalityFilter} />
                <div style={{ padding: '8px 0 4px' }}>
                  <TextField label="Search peripheral nerves" type="search" icon={Search} placeholder="Median nerve" value={bodySearch} onChange={setBodySearch} />
                </div>
                {filteredBundles.length === 0 ? (
                  <Note>No nerves match these filters.</Note>
                ) : (
                  <List maxHeight={260}>
                    {filteredBundles.map(bundle => (
                      <ListItem
                        key={bundle.id}
                        title={bundle.name}
                        subtitle={`${bundle.origin} → ${bundle.terminal}`}
                        selected={activeNerveBundleId === bundle.id}
                        hint={activeNerveBundleId === bundle.id ? 'Show all nerves again' : 'Show only this nerve and frame it'}
                        trailing={<BundleBadge bundle={bundle} />}
                        onClick={() => handleSelectBundle(bundle)}
                      />
                    ))}
                  </List>
                )}
                {activeNerveBundleId && (
                  <div style={{ paddingTop: '4px' }}>
                    <ActionButton label="Show all nerves" onTrigger={() => setActiveNerveBundleId(null)} />
                  </div>
                )}
              </ControlGroup>
            )}

            <ControlGroup title="Top hubs" icon={Compass} aside="By tract count">
              <List>
                {topHubs.map(({ node, degree }, i) => (
                  <ListItem
                    key={node.id}
                    leading={i + 1}
                    title={node.label}
                    trailing={`${degree} tracts`}
                    hint="Select this region"
                    onClick={() => handleSelectNode(node)}
                  />
                ))}
              </List>
            </ControlGroup>

            <ControlGroup title="Dataset" icon={Database}>
              <Telemetry label="Regions" value="82 (Desikan-Killiany)" />
              <Telemetry label="Template" value="HCP842" />
              <Telemetry label="Spectrum" value="100 levels" />
              <Note>
                Compiled by fusing the <strong>ENIGMA Toolbox</strong> structural and functional matrices (82 Desikan-Killiany cortical and subcortical regions) with the <strong>HCP842 Diffusion Atlas</strong> (842 healthy human subjects). Pathways are filtered across a 100-level persistence spectrum and routed through canonical 3D white matter corridors (Corpus Callosum and Internal Capsule).
              </Note>
            </ControlGroup>
          </>
        )}
      </div>
    </div>
  )
}
