import React, { useMemo } from 'react';
import { useStore } from '../../store/useStore';
import { hierarchyData } from '../../store/entityRegistry';
import { findNodeAndPath } from '../../utils/treeUtils';
import { useModuleStore } from '../../store/moduleStore';
import { ControlGroup, Note, Telemetry } from '../../components/controls';

export const InspectorPanel = () => {
  const selectedNodeId = useStore(state => state.selectedNodeId);
  const setSelectedNodeId = useStore(state => state.setSelectedNodeId);
  const setTargetBounds = useStore(state => state.setTargetBounds);

  const activeModulesRecord = useModuleStore(state => state.activeModules);
  const registeredModules = useModuleStore(state => state.registeredModules);

  const inspectorContributions = useMemo(() => {
    return Object.keys(activeModulesRecord)
      .filter(id => activeModulesRecord[id])
      .map(id => registeredModules[id])
      .filter(Boolean)
      .flatMap(m => m.inspectorContributions || []);
  }, [activeModulesRecord, registeredModules]);

  const selectionInfo = useMemo(() => {
    if (!selectedNodeId) return null;
    return findNodeAndPath(hierarchyData, selectedNodeId);
  }, [selectedNodeId]);

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '6px 8px', backgroundColor: 'var(--bg-header)', borderBottom: '1px solid var(--ui-border)' }}>
        <h3 style={{ margin: 0, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--text-secondary)' }}>
          Inspector
        </h3>
      </div>
      <div style={{ padding: '12px 12px 16px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '20px' }}>
        {!selectionInfo ? (
          <Note>Select a structure in the Explorer or 3D view to see its details.</Note>
        ) : (
          <>
            {/* Breadcrumb hierarchy and the selected entity's name (selection color, matching its Explorer row) */}
            <div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '6px', fontSize: '12px', color: 'var(--text-secondary)' }}>
                {selectionInfo.path.map((ancestor, i) => {
                  if (i === 0) return null; // Skip the dataset root for a cleaner trail
                  return (
                    <React.Fragment key={ancestor.id}>
                      <span
                        style={{ cursor: 'pointer', color: 'var(--text-interactive)' }}
                        onClick={() => {
                          setSelectedNodeId(ancestor.id);
                          if (ancestor.center) {
                            setTargetBounds({ center: ancestor.center, radius: ancestor.radius || 0.1 });
                          }
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.textDecoration = 'underline'}
                        onMouseLeave={(e) => e.currentTarget.style.textDecoration = 'none'}
                      >
                        {ancestor.name}
                      </span>
                      <span>/</span>
                    </React.Fragment>
                  );
                })}
              </div>
              <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: 'var(--accent-selection)' }}>
                {selectionInfo.node.name}
              </h2>
            </div>

            <ControlGroup title="Properties">
              <Telemetry label="Type" value={<span style={{ textTransform: 'capitalize' }}>{selectionInfo.node.type}</span>} />
              {selectionInfo.node.type === 'mesh' && (
                <>
                  <Telemetry label="Raw polygons" value={selectionInfo.node.poly_count?.toLocaleString()} />
                  <Telemetry label="Raw vertices" value={selectionInfo.node.vert_count?.toLocaleString()} />
                </>
              )}
            </ControlGroup>

            {/* Dynamic module inspector contributions */}
            {inspectorContributions
              .filter(contrib => !contrib.predicate || contrib.predicate(selectedNodeId))
              .map(contrib => (
                <contrib.component key={contrib.id} entityId={selectedNodeId!} />
              ))}

            <ControlGroup title="Article">
              <Note>
                Wiki database content for <strong>{selectionInfo.node.name}</strong> will be dynamically injected here in the future.
              </Note>
            </ControlGroup>
          </>
        )}
      </div>
    </div>
  );
};
