import React, { useMemo } from 'react';
import { useStore, hoverEntity } from '../../store/useStore';
import { useLayoutStore } from '../../store/layoutStore';
import { hierarchyData } from '../../store/entityRegistry';
import { findNodeAndPath } from '../../utils/treeUtils';
import { useConnectomeStore, nodeEntityIds } from './connectomeStore';
import { CornerUpRight, Activity } from 'lucide-react';
import { ControlGroup, List, ListItem, Note, Telemetry } from '../../components/controls';

/**
 * Inspector sections for the selected entity: neurochemistry of a matching nerve bundle
 * and connectome connectivity of a matching brain region. Rendered inside the Inspector,
 * which is entirely about the selection, so the sections use the default tone.
 */
export const ConnectomeInspectorCard: React.FC<{ entityId: string }> = ({ entityId }) => {
  const setSelectedNodeId = useStore(state => state.setSelectedNodeId);
  const setTargetBounds = useStore(state => state.setTargetBounds);

  const connectomeNodes = useConnectomeStore(state => state.nodes);
  const connectomeActiveEdges = useConnectomeStore(state => state.activeEdges);
  const connectomeDensity = useConnectomeStore(state => state.density);
  const nerveBundles = useConnectomeStore(state => state.nerveBundles);

  const selectionInfo = useMemo(() => {
    if (!entityId) return null;
    return findNodeAndPath(hierarchyData, entityId);
  }, [entityId]);

  const matchedBundle = useMemo(() => {
    if (!entityId) return null;
    return nerveBundles.find(c => 
      c.id === entityId ||
      (selectionInfo && (
        c.name.toLowerCase().includes(selectionInfo.node.name.toLowerCase()) ||
        selectionInfo.node.name.toLowerCase().includes(c.name.toLowerCase().replace(" (left)", "").replace(" (right)", "").trim())
      ))
    );
  }, [entityId, nerveBundles, selectionInfo]);

  const matchedConnectome = useMemo(() => {
    if (!entityId) return null;
    const node = connectomeNodes.find(n => 
      n.id === entityId || 
      nodeEntityIds(n).includes(entityId) || 
      (selectionInfo && n.label.toLowerCase() === selectionInfo.node.name.toLowerCase())
    );
    if (!node) return null;

    const partners: { partner: typeof connectomeNodes[0], weight: number }[] = [];
    connectomeActiveEdges.forEach(e => {
      if (e.source === node.id) {
        const tgt = connectomeNodes.find(n => n.id === e.target);
        if (tgt) partners.push({ partner: tgt, weight: e.structural_weight });
      } else if (e.target === node.id) {
        const src = connectomeNodes.find(n => n.id === e.source);
        if (src) partners.push({ partner: src, weight: e.structural_weight });
      }
    });
    partners.sort((a, b) => b.weight - a.weight);
    return { node, partners };
  }, [entityId, connectomeNodes, connectomeActiveEdges, selectionInfo]);

  const neurochemistry = matchedBundle?.neurochemistry;
  if (!matchedConnectome && !neurochemistry) return null;

  return (
    <>
      {/* 1. Peripheral nerve neurochemistry */}
      {matchedBundle && neurochemistry && (
        <ControlGroup title="Neurochemistry" icon={Activity} aside={matchedBundle.badge || matchedBundle.modality?.toUpperCase()}>
          <Telemetry label="Neurotransmitter" value={neurochemistry.primary_transmitter} title={neurochemistry.primary_transmitter} />
          <Telemetry label="Receptor subtype" value={neurochemistry.target_receptor} title={neurochemistry.target_receptor} />
          <Telemetry label="Synaptic target" value={neurochemistry.synaptic_target} title={neurochemistry.synaptic_target} />
          <Note title="Effector mechanism">{neurochemistry.effector_action}</Note>
          <Note>Ref: {neurochemistry.citation}</Note>
        </ControlGroup>
      )}

      {/* 2. Brain connectome connectivity */}
      {matchedConnectome && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, fontSize: '12px', color: 'var(--text-secondary)' }}>
            <span>Tract cutoff</span>
            <span>{connectomeDensity.toFixed(0)}%</span>
          </div>
          <Telemetry label="Parcellation" value={`${matchedConnectome.node.enigma_id} (${matchedConnectome.node.type})`} />
          <Telemetry label="Active connections" value={`${matchedConnectome.partners.length} tracts`} />
          {matchedConnectome.node.match && matchedConnectome.node.match !== 'exact' && (
            <Note>
              {matchedConnectome.node.match === 'broader'
                ? `The 3D model has no separate part for ${matchedConnectome.node.label.replace(/\.[lr]$/, '')}; the highlighted structure is larger than this region.`
                : `The 3D model divides the cortex differently; the highlighted structure only roughly covers ${matchedConnectome.node.label.replace(/\.[lr]$/, '')}.`}
            </Note>
          )}
          {matchedConnectome.partners.length > 0 && (
            <>
              <List maxHeight={160}>
                {matchedConnectome.partners.slice(0, 5).map(({ partner, weight }) => (
                  <ListItem
                    key={partner.id}
                    title={partner.label}
                    hint="Select this region"
                    trailing={<>{weight.toFixed(1)}<CornerUpRight size={12} /></>}
                    onClick={() => {
                      setSelectedNodeId(partner.mesh_id || partner.id);
                      setTargetBounds({ center: partner.center, radius: partner.radius || 0.05 });
                    }}
                    onMouseEnter={() => hoverEntity(partner.mesh_id || partner.id)}
                    onMouseLeave={() => hoverEntity(null)}
                  />
                ))}
              </List>
              {matchedConnectome.partners.length > 5 && (
                <div style={{ paddingTop: '6px' }}>
                  <button
                    type="button"
                    onClick={() => useLayoutStore.getState().openDestination('connectome')}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      color: 'var(--text-interactive)',
                      fontSize: '12px'
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
                    onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
                  >
                    +{matchedConnectome.partners.length - 5} more in Connectome &rarr;
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
};
