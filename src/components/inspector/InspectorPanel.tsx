import React, { useMemo } from 'react'
import { ChevronDown, ChevronRight, Settings } from 'lucide-react'
import { useStore } from '../../store/useStore'
import { useActiveExtensions, useExtensionStore } from '../../store/extensionStore'
import { useLayoutStore } from '../../store/layoutStore'
import { resolveEntityMetadata } from '../../store/entityMeta'
import { useExplorerStore } from '../explorer/explorerStore'
import { IconButton, Note, Telemetry } from '../../components/controls'
import type { ExtensionManifest, IconComponent } from '../../types/engine'

function getDestinationLabel(targetId: string, registeredExtensions: Record<string, ExtensionManifest>): string {
  if (targetId === 'explorer') return 'Explorer'
  if (targetId === 'inspector') return 'Inspector'
  const extensions = Object.values(registeredExtensions)
  for (const ext of extensions) {
    const c = ext.canvases?.find(canvas => canvas.id === targetId)
    if (c) return c.label
  }
  for (const ext of extensions) {
    const p = ext.sidebarPanels?.find(panel => panel.id === targetId)
    if (p) return p.label
  }
  const match = extensions.find(ext => ext.id === targetId)
  if (match) return match.name || match.label || match.id
  return targetId.charAt(0).toUpperCase() + targetId.slice(1)
}

export interface InspectorCardProps {
  id: string
  title: string
  icon?: IconComponent
  aside?: React.ReactNode
  opens?: string
  children: React.ReactNode
}

export const InspectorCard: React.FC<InspectorCardProps> = ({
  id,
  title,
  icon: Icon,
  aside,
  opens,
  children
}) => {
  const collapsedCardIds = useLayoutStore(state => state.collapsedCardIds)
  const toggleCardCollapsed = useLayoutStore(state => state.toggleCardCollapsed)
  const openDestination = useLayoutStore(state => state.openDestination)
  const registeredExtensions = useExtensionStore(state => state.registeredExtensions)

  const isCollapsed = collapsedCardIds.includes(id)
  const destLabel = opens ? getDestinationLabel(opens, registeredExtensions) : undefined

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
                e.stopPropagation()
                openDestination(opens)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation()
                  e.preventDefault()
                  openDestination(opens)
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
  )
}

/**
 * Domain-agnostic Inspector host.
 * Works for ANY selected ID or key — never depends on Z-Anatomy or any single dataset.
 * Displays resolved metadata (label, optional breadcrumbs, optional details) plus all
 * matching `inspectorContributions` from active extensions.
 */
export const InspectorPanel = () => {
  const selectedNodeId = useStore(state => state.selectedNodeId)
  const setSelectedNodeId = useStore(state => state.setSelectedNodeId)
  const setTargetBounds = useStore(state => state.setTargetBounds)
  const activeExtensions = useActiveExtensions()
  const loadedTrees = useExplorerStore(state => state.loadedTrees)

  const inspectorContributions = useMemo(() => {
    return activeExtensions
      .flatMap(ext => ext.inspectorContributions || [])
      .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0))
  }, [activeExtensions])

  const meta = useMemo(
    () => resolveEntityMetadata(selectedNodeId, activeExtensions, loadedTrees),
    [selectedNodeId, activeExtensions, loadedTrees]
  )

  const matchingCards = useMemo(() => {
    if (!selectedNodeId) return []
    return inspectorContributions.filter(contrib => !contrib.predicate || contrib.predicate(selectedNodeId))
  }, [inspectorContributions, selectedNodeId])

  const visibleDetails = useMemo(() => {
    if (!meta?.details) return []
    return meta.details.filter(row => !row.devOnly || import.meta.env.DEV)
  }, [meta])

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
          Inspector
        </h3>
        <IconButton
          icon={Settings}
          label="Inspector settings"
          onTrigger={() => useLayoutStore.getState().openSettings('core.inspector')}
        />
      </div>
      <div style={{ padding: '12px 12px 16px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '20px' }}>
        {!meta || !selectedNodeId ? (
          <Note>Select an item in the Explorer or viewport to see its details.</Note>
        ) : (
          <>
            {/* Optional breadcrumbs + selection heading */}
            <div>
              {meta.breadcrumbs && meta.breadcrumbs.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '6px', fontSize: '12px', color: 'var(--text-secondary)' }}>
                  {meta.breadcrumbs.map((crumb, i) => (
                    <React.Fragment key={`${crumb.id}-${i}`}>
                      <span
                        style={{ cursor: 'pointer', color: 'var(--text-interactive)' }}
                        onClick={() => {
                          setSelectedNodeId(crumb.id)
                          if (crumb.bounds) setTargetBounds(crumb.bounds)
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
                        onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
                      >
                        {crumb.label}
                      </span>
                      <span>/</span>
                    </React.Fragment>
                  ))}
                </div>
              )}
              <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: 'var(--accent-selection)' }}>
                {meta.label}
              </h2>
            </div>

            {/* Dynamic extension inspector contributions */}
            {matchingCards.map(contrib => (
              <InspectorCard
                key={contrib.id}
                id={contrib.id}
                title={contrib.label || contrib.id}
                icon={contrib.icon}
                opens={contrib.opens}
              >
                <contrib.component entityId={selectedNodeId} />
              </InspectorCard>
            ))}

            {matchingCards.length === 0 && visibleDetails.length === 0 && (
              <Note>No active extensions have details for this selection.</Note>
            )}

            {/* Provider-supplied details (e.g. dev model stats, canonical key) */}
            {visibleDetails.length > 0 && (
              <InspectorCard id="properties" title={import.meta.env.DEV ? 'Model details (dev)' : 'Details'}>
                {visibleDetails.map(row => (
                  <Telemetry key={row.label} label={row.label} value={row.value} />
                ))}
              </InspectorCard>
            )}
          </>
        )}
      </div>
    </div>
  )
}
