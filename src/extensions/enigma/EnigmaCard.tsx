import React, { useEffect, useMemo, useState } from 'react'
import { CornerUpRight } from 'lucide-react'
import { useStore, hoverEntity } from '../../store/useStore'
import { List, ListItem, Note } from '../../components/controls'
import { useEnigmaStore, findEnigmaNode, enigmaPartners } from './enigmaStore'

const SHOWN = 5

/**
 * Brain connections of the selected region (ENIGMA). Hover a row: that region lights up while
 * the selection stays. Click: select it.
 */
export const EnigmaCard: React.FC<{ entityId: string }> = ({ entityId }) => {
  const status = useEnigmaStore(s => s.status)
  const load = useEnigmaStore(s => s.load)
  const nodes = useEnigmaStore(s => s.nodes)
  const edges = useEnigmaStore(s => s.edges)
  const percentile = useEnigmaStore(s => s.percentile)
  const setSelectedNodeId = useStore(s => s.setSelectedNodeId)
  const setTargetBounds = useStore(s => s.setTargetBounds)
  // "Show all" belongs to one entity; selecting another collapses it again
  const [expandedFor, setExpandedFor] = useState<string | null>(null)

  useEffect(() => { load() }, [load])

  const node = useMemo(() => findEnigmaNode(nodes, entityId), [nodes, entityId])
  const partners = useMemo(() => (node ? enigmaPartners(node, nodes, edges) : []), [node, nodes, edges])

  if (status === 'loading' || status === 'idle') return <Note>Loading…</Note>
  if (status === 'error') return <Note>ENIGMA data could not be loaded.</Note>
  if (!node) return null

  const region = node.label.replace(/\.[lr]$/, '')
  const shown = expandedFor === entityId ? partners : partners.slice(0, SHOWN)

  return (
    <div>
      {partners.length > 0 ? (
        <>
          <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: 4 }}>
            Strongest connections of {region} ({node.hemisphere}) · hover to light up, click to select
          </div>
          <List maxHeight={expandedFor === entityId ? 320 : 160}>
            {shown.map(({ partner, weight }) => (
              <ListItem
                key={partner.id}
                title={partner.label.replace(/\.l$/, ' (left)').replace(/\.r$/, ' (right)') + (partner.mesh_id ? '' : ' · not in the 3D model')}
                hint={partner.mesh_id ? 'Select this region' : 'The 3D model has no part for this region'}
                trailing={<>{weight.toFixed(1)}{partner.mesh_id && <CornerUpRight size={12} />}</>}
                onClick={partner.mesh_id ? () => {
                  setSelectedNodeId(partner.mesh_id!)
                  setTargetBounds({ center: partner.center, radius: partner.radius || 0.05 })
                } : () => { /* no 3D part to select */ }}
                onMouseEnter={() => hoverEntity(partner.mesh_id)}
                onMouseLeave={() => hoverEntity(null)}
              />
            ))}
          </List>
          {partners.length > SHOWN && (
            <button
              type="button"
              onClick={() => setExpandedFor(expandedFor === entityId ? null : entityId)}
              style={{ background: 'none', border: 'none', padding: '6px 0 0', cursor: 'pointer', color: 'var(--text-interactive)', fontSize: '12px' }}
            >
              {expandedFor === entityId ? 'Show fewer' : `Show all ${partners.length}`}
            </button>
          )}
        </>
      ) : (
        <Note>No strong connections for {region} ({node.hemisphere}) at this cutoff.</Note>
      )}
      {node.match !== 'exact' && (
        <Note>
          {node.match === 'broader'
            ? `The 3D model has no separate part for ${region}; the highlighted structure is larger than this region.`
            : `The 3D model divides the cortex differently; the highlighted structure only roughly covers ${region}.`}
        </Note>
      )}
      <Note>
        Numbers: structural connection strength, ENIGMA Toolbox normative connectome (Human Connectome
        Project subjects){percentile !== null ? `; strongest ${(100 - percentile).toFixed(0)}% of connections kept` : ''}.
        Region-to-mesh matches are hand-made and unreviewed.
      </Note>
    </div>
  )
}
