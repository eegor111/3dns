import React, { useEffect, useMemo, useState } from 'react'
import { useStore, hoverEntity } from '../../store/useStore'
import { List, ListItem, Note } from '../../components/controls'
import { useYeoStore, regionsForEntity, regionEntityIds, type YeoRegion } from './yeoStore'

const regionLabel = (r: YeoRegion) => `${r.names[0] ?? r.region} (${r.side})`

/**
 * Which of the seven Yeo networks the selected brain region belongs to, how much, and the
 * other regions of that network: hover to light one, or light up the whole network.
 */
export const YeoCard: React.FC<{ entityId: string }> = ({ entityId }) => {
  const status = useYeoStore(s => s.status)
  const load = useYeoStore(s => s.load)
  const regions = useYeoStore(s => s.regions)
  const networks = useYeoStore(s => s.networks)
  const setMarkedEntityIds = useStore(s => s.setMarkedEntityIds)
  const setSelectedNodeId = useStore(s => s.setSelectedNodeId)
  const [litNetwork, setLitNetwork] = useState<string | null>(null)

  useEffect(() => { load() }, [load])
  // Don't leave a network lit when the card goes away
  useEffect(() => () => { if (litNetwork) setMarkedEntityIds([]) }, [litNetwork, setMarkedEntityIds])

  const regionIds = useMemo(() => regionsForEntity(regions, entityId), [regions, entityId])

  if (status === 'loading' || status === 'idle') return <Note>Loading…</Note>
  if (status === 'error') return <Note>Network data could not be loaded.</Note>
  if (regionIds.length === 0) return null

  const region = regions[regionIds[0]]
  const network = networks.find(n => n.id === region.network)
  const nameOf = (code: string) => networks.find(n => n.id === code)?.name ?? code
  const others = (network?.regions ?? []).filter(id => id !== regionIds[0])

  const toggleNetwork = () => {
    if (!network) return
    if (litNetwork === network.id) {
      setMarkedEntityIds([])
      setLitNetwork(null)
    } else {
      setMarkedEntityIds(network.regions.flatMap(id => regionEntityIds(regions[id])))
      setLitNetwork(network.id)
    }
  }

  return (
    <div>
      {regionIds.length > 1 && (
        <Note>This structure covers {regionIds.length} atlas regions; showing {regionLabel(region)}.</Note>
      )}
      <div style={{ fontSize: '12.5px', marginBottom: 6 }}>
        Mostly in the <strong>{network?.name ?? 'unknown'}</strong> network
      </div>
      {Object.entries(region.shares).filter(([, v]) => v >= 0.05).map(([code, v]) => (
        <div key={code} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '11.5px', marginBottom: 3 }}>
          <span style={{ width: 150, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nameOf(code)}</span>
          <span style={{ flex: 1, height: 6, background: 'var(--ui-border)', borderRadius: 3 }}>
            <span style={{ display: 'block', width: `${Math.round(v * 100)}%`, height: '100%', background: 'var(--accent-active)', borderRadius: 3 }} />
          </span>
          <span style={{ width: 32, textAlign: 'right' }}>{Math.round(v * 100)}%</span>
        </div>
      ))}
      {network && (
        <button
          type="button"
          onClick={toggleNetwork}
          style={{ background: 'none', border: 'none', padding: '6px 0', cursor: 'pointer', color: 'var(--text-interactive)', fontSize: '12px' }}
        >
          {litNetwork === network.id ? 'Clear highlight' : `Light up the whole ${network.name} network`}
        </button>
      )}
      {others.length > 0 && (
        <>
          <div style={{ fontSize: '11px', color: 'var(--text-secondary)', margin: '4px 0' }}>
            Other regions mostly in this network · hover to light up, click to select
          </div>
          <List maxHeight={160}>
            {others.map(id => {
              const r = regions[id]
              const meshes = regionEntityIds(r)
              return (
                <ListItem
                  key={id}
                  title={regionLabel(r) + (meshes.length ? '' : ' · not in the 3D model')}
                  hint={meshes.length ? 'Select this region' : 'The 3D model has no part for this region'}
                  trailing={`${Math.round((r.shares[network!.id] ?? 0) * 100)}%`}
                  onClick={meshes[0] ? () => setSelectedNodeId(meshes[0]) : () => { /* no 3D part to select */ }}
                  onMouseEnter={() => hoverEntity(meshes[0] ?? null)}
                  onMouseLeave={() => hoverEntity(null)}
                />
              )
            })}
          </List>
        </>
      )}
      <Note>
        Yeo et al. 2011 resting-state networks (cortex only), via the Schaefer 2018 atlas; overlap with the
        Desikan-Killiany regions computed on the ENIGMA Toolbox surface. Region-to-mesh matches are hand-made and unreviewed.
      </Note>
    </div>
  )
}
