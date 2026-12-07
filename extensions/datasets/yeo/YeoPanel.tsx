import { useEffect, useMemo } from 'react'
import { Share2 } from 'lucide-react'
import { hoverEntity, useStore } from '@core/store'
import { ControlGroup, List, ListItem, Note, PanelShell } from '@core/ui'
import { findYeoNetwork, networkEntityIds, regionEntityIds, useYeoStore } from './yeoStore'

/** Live Yeo 2011 panel: select any of the 7 cortical resting-state networks and browse its regions. */
export function YeoPanel() {
  const status = useYeoStore(s => s.status)
  const networks = useYeoStore(s => s.networks)
  const regions = useYeoStore(s => s.regions)
  const load = useYeoStore(s => s.load)
  const selectNetwork = useYeoStore(s => s.selectNetwork)
  const selectedNodeId = useStore(s => s.selectedNodeId)
  const setSelectedNodeId = useStore(s => s.setSelectedNodeId)

  useEffect(() => {
    load()
  }, [load])

  const activeNetwork = useMemo(
    () => findYeoNetwork(networks, selectedNodeId) ?? null,
    [networks, selectedNodeId]
  )

  return (
    <PanelShell title="Yeo 2011">
      {status === 'loading' || status === 'idle' ? (
        <Note>Loading Yeo 2011 networks…</Note>
      ) : status === 'error' ? (
        <Note>Yeo 2011 data could not be loaded.</Note>
      ) : (
        <>
          <ControlGroup title="Resting-state networks" icon={Share2} aside="Click to select">
            <List>
              {networks.map(net => {
                const isSelected = activeNetwork?.id === net.id
                return (
                  <ListItem
                    key={net.id}
                    title={net.name}
                    selected={isSelected}
                    trailing={`${net.regions.length}`}
                    hint={isSelected ? 'Deselect network' : `Select ${net.name} network`}
                    onClick={() => selectNetwork(isSelected ? null : net.id)}
                    onMouseEnter={() => {
                      const meshes = networkEntityIds(net, regions)
                      hoverEntity(meshes[0] ?? net.key, meshes)
                    }}
                    onMouseLeave={() => hoverEntity(null)}
                  />
                )
              })}
            </List>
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
                      onMouseEnter={() => hoverEntity(meshes[0] ?? null, meshes)}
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
    </PanelShell>
  )
}
