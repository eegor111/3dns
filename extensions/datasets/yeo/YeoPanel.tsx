import { useEffect, useMemo } from 'react'
import { Share2 } from 'lucide-react'
import { hoverEntity, useStore } from '@core/store'
import { ActionButton, ControlGroup, List, ListItem, Note } from '@core/ui'
import { regionEntityIds, useYeoStore } from './yeoStore'

/** Live Yeo 2011 panel: highlight any of the 7 cortical resting-state networks and browse its regions. */
export function YeoPanel() {
  const status = useYeoStore(s => s.status)
  const networks = useYeoStore(s => s.networks)
  const regions = useYeoStore(s => s.regions)
  const highlightedNetworkId = useYeoStore(s => s.highlightedNetworkId)
  const load = useYeoStore(s => s.load)
  const toggleHighlightNetwork = useYeoStore(s => s.toggleHighlightNetwork)
  const setSelectedNodeId = useStore(s => s.setSelectedNodeId)

  useEffect(() => {
    load()
  }, [load])

  const activeNetwork = useMemo(
    () => networks.find(n => n.id === highlightedNetworkId) ?? null,
    [networks, highlightedNetworkId]
  )

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', fontFamily: 'var(--font-ui)' }}>
      <div
        style={{
          padding: '6px 8px',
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
          Yeo 2011
        </h3>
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
          <Note>Loading Yeo 2011 networks…</Note>
        ) : status === 'error' ? (
          <Note>Yeo 2011 data could not be loaded.</Note>
        ) : (
          <>
            <ControlGroup title="Resting-state networks" icon={Share2} aside="Click to highlight">
              <List>
                {networks.map(net => {
                  const isLit = highlightedNetworkId === net.id
                  return (
                    <ListItem
                      key={net.id}
                      title={net.name}
                      selected={isLit}
                      trailing={`${net.regions.length}`}
                      hint={isLit ? 'Clear highlight' : `Highlight ${net.name} in 3D`}
                      onClick={() => toggleHighlightNetwork(net.id)}
                    />
                  )
                })}
              </List>
              {highlightedNetworkId && (
                <div style={{ paddingTop: '6px' }}>
                  <ActionButton label="Clear highlight" onTrigger={() => toggleHighlightNetwork(null)} />
                </div>
              )}
            </ControlGroup>

            {activeNetwork && (
              <ControlGroup title={activeNetwork.name} aside={`${activeNetwork.regions.length} regions`}>
                <List maxHeight={280}>
                  {activeNetwork.regions.map(id => {
                    const r = regions[id]
                    if (!r) return null
                    const meshes = regionEntityIds(r)
                    const share = Math.round((r.shares[activeNetwork.id] ?? 0) * 100)
                    return (
                      <ListItem
                        key={id}
                        title={`${r.label} (${r.side})`}
                        trailing={`${share}%`}
                        hint={meshes.length ? 'Select this region' : 'Not mapped to a loaded 3D mesh'}
                        onClick={() => { if (meshes[0]) setSelectedNodeId(meshes[0]) }}
                        onMouseEnter={() => hoverEntity(meshes[0] ?? null)}
                        onMouseLeave={() => hoverEntity(null)}
                      />
                    )
                  })}
                </List>
              </ControlGroup>
            )}

            <Note>
              Yeo et al. 2011 seven resting-state cortical networks, mapped to Desikan-Killiany regions via the Schaefer 2018 atlas.
            </Note>
          </>
        )}
      </div>
    </div>
  )
}
