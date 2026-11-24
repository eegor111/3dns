import React, { useMemo } from 'react';
import { useStore } from '../../store/useStore';
import { hierarchyData } from '../../store/entityRegistry';
import { findNodeAndPath } from '../../utils/treeUtils';
import { useExtensionStore } from '../../store/extensionStore';
import { useLayoutStore } from '../../store/layoutStore';
import { Note, Telemetry } from '../../components/controls';
import type { ExtensionManifest, IconComponent } from '../../types/engine';
import { ChevronDown, ChevronRight } from 'lucide-react';

function getDestinationLabel(targetId: string, registeredExtensions: Record<string, ExtensionManifest>): string {
  const extensions = Object.values(registeredExtensions);
  // Check canvases
  for (const ext of extensions) {
    const c = ext.canvases?.find(canvas => canvas.id === targetId);
    if (c) return c.label;
  }
  if (targetId === 'anatomy-3d') return '3D Anatomy';
  // Check sidebar panels
  for (const ext of extensions) {
    const p = ext.sidebarPanels?.find(panel => panel.id === targetId);
    if (p) return p.label;
  }
  // Check extension itself
  const match = extensions.find(ext => ext.id === targetId);
  if (match) return match.name || match.label || match.id;
  return targetId.charAt(0).toUpperCase() + targetId.slice(1);
}

export interface InspectorCardProps {
  id: string;
  title: string;
  icon?: IconComponent;
  aside?: React.ReactNode;
  opens?: string;
  children: React.ReactNode;
}

export const InspectorCard: React.FC<InspectorCardProps> = ({
  id,
  title,
  icon: Icon,
  aside,
  opens,
  children
}) => {
  const collapsedCardIds = useLayoutStore(state => state.collapsedCardIds);
  const toggleCardCollapsed = useLayoutStore(state => state.toggleCardCollapsed);
  const openDestination = useLayoutStore(state => state.openDestination);
  const registeredExtensions = useExtensionStore(state => state.registeredExtensions);

  const isCollapsed = collapsedCardIds.includes(id);
  const destLabel = opens ? getDestinationLabel(opens, registeredExtensions) : undefined;

  return (
    <section className="ctl ctl-section">
      <header
        className="ctl-section-head"
        style={{ cursor: 'pointer', userSelect: 'none' }}
        onClick={() => toggleCardCollapsed(id)}
      >
        <span className="ctl-section-title" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              color: 'var(--text-secondary)'
            }}
          >
            {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
          </span>
          {Icon && <Icon size={14} />}
          {opens ? (
            <span
              role="link"
              tabIndex={0}
              style={{
                cursor: 'pointer',
                color: 'var(--text-interactive)'
              }}
              onClick={(e) => {
                e.stopPropagation();
                openDestination(opens);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  e.preventDefault();
                  openDestination(opens);
                }
              }}
              onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
              onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
            >
              {title}
            </span>
          ) : (
            <span>{title}</span>
          )}
        </span>
        {aside && <span className="ctl-section-aside">{aside}</span>}
      </header>

      {!isCollapsed && (
        <>
          {children}
          {opens && destLabel && (
            <div style={{ marginTop: '8px', paddingTop: '4px' }}>
              <button
                type="button"
                onClick={() => openDestination(opens)}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  fontSize: '12px',
                  color: 'var(--text-interactive)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
                onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
                onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
              >
                Open in {destLabel} &rarr;
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
};

export const InspectorPanel = () => {
  const selectedNodeId = useStore(state => state.selectedNodeId);
  const setSelectedNodeId = useStore(state => state.setSelectedNodeId);
  const setTargetBounds = useStore(state => state.setTargetBounds);

  const activeExtensionsRecord = useExtensionStore(state => state.activeExtensions);
  const registeredExtensions = useExtensionStore(state => state.registeredExtensions);

  const inspectorContributions = useMemo(() => {
    return Object.keys(activeExtensionsRecord)
      .filter(id => activeExtensionsRecord[id])
      .map(id => registeredExtensions[id])
      .filter(Boolean)
      .flatMap(ext => ext.inspectorContributions || [])
      .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0)); // lower first, like other priority fields
  }, [activeExtensionsRecord, registeredExtensions]);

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

            {/* Dynamic extension inspector contributions */}
            {inspectorContributions
              .filter(contrib => !contrib.predicate || contrib.predicate(selectedNodeId))
              .map(contrib => (
                <InspectorCard
                  key={contrib.id}
                  id={contrib.id}
                  title={contrib.label || contrib.id}
                  icon={contrib.icon}
                  opens={contrib.opens}
                >
                  <contrib.component entityId={selectedNodeId!} />
                </InspectorCard>
              ))}

            {/* Model diagnostics: dev builds only (students don't need polygon counts) */}
            {import.meta.env.DEV && (
              <InspectorCard id="properties" title="Model details (dev)">
                <Telemetry label="Type" value={<span style={{ textTransform: 'capitalize' }}>{selectionInfo.node.type}</span>} />
                {selectionInfo.node.type === 'mesh' && (
                  <>
                    <Telemetry label="Raw polygons" value={selectionInfo.node.poly_count?.toLocaleString()} />
                    <Telemetry label="Raw vertices" value={selectionInfo.node.vert_count?.toLocaleString()} />
                  </>
                )}
                {typeof selectionInfo.node.structure === 'string' && (
                  <Telemetry label="Structure key" value={selectionInfo.node.structure} />
                )}
              </InspectorCard>
            )}
          </>
        )}
      </div>
    </div>
  );
};
