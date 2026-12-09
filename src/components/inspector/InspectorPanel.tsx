import React, { useMemo, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Info } from 'lucide-react'
import { hoverEntity, useStore } from '../../store/useStore'
import { useActiveExtensions, useExtensionStore } from '../../store/extensionStore'
import { useCrosswalkStore } from '../../store/crosswalkRegistry'
import { useLayoutStore } from '../../store/layoutStore'
import { resolveEntityMetadata, useEntityMetaStore } from '../../store/entityMeta'
import { useExplorerStore } from '../explorer/explorerStore'
import { selectEntity } from '../explorer/explorerActions'
import { getEntityIdsByStructure } from '../../store/entityLinks'
import { getBindingsForEntity } from '../../store/bindingRegistry'
import { SimBindingsCard } from './SimBindingsCard'
import { Note, Telemetry } from '../../components/controls'
import { PanelShell } from '../panels/PanelShell'
import { ExtensionInfoModal } from './ExtensionInfoModal'
import type { EntityBreadcrumb, ExtensionManifest, IconComponent } from '../../types/engine'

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
  /** Extension that contributed the card: shows an info icon that opens its overview */
  extension?: ExtensionManifest
  children: React.ReactNode
}

export const InspectorCard: React.FC<InspectorCardProps> = ({
  id,
  title,
  icon: Icon,
  aside,
  opens,
  extension,
  children
}) => {
  const [infoOpen, setInfoOpen] = useState(false)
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
        style={{ cursor: 'pointer', userSelect: 'none', paddingBottom: '10px' }}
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
                color: 'var(--text-strong)'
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
            <span style={{ color: 'var(--text-strong)' }}>{title}</span>
          )}
          {extension && (
            <button
              type="button"
              aria-label={`About ${extension.name || extension.id}`}
              title={`About ${extension.name || extension.id}`}
              onClick={(e) => {
                e.stopPropagation()
                setInfoOpen(true)
              }}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                color: 'var(--text-secondary)'
              }}
            >
              <Info size={12} />
            </button>
          )}
        </span>
        {aside && <span className="ctl-section-aside">{aside}</span>}
      </header>

      {!isCollapsed && (
        <>
          {children}
          {opens && destLabel && (
            <div style={{ marginTop: '12px' }}>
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
      {infoOpen && extension && <ExtensionInfoModal extension={extension} onClose={() => setInfoOpen(false)} />}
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
  const crosswalkRevision = useCrosswalkStore(state => state.revision)
  const metaRevision = useEntityMetaStore(state => state.revision)
  const activeTreeId = useExplorerStore(state => state.activeTreeId)

  const inspectorContributions = useMemo(() => {
    return activeExtensions
      .flatMap(ext => (ext.inspectorContributions || []).map(contrib => ({ contrib, ext })))
      .sort((a, b) => (a.contrib.priority ?? 0) - (b.contrib.priority ?? 0))
  }, [activeExtensions])

  const meta = useMemo(
    () => (crosswalkRevision >= 0 && metaRevision >= 0
      ? resolveEntityMetadata(selectedNodeId, activeExtensions, loadedTrees, { activeTreeId })
      : null),
    [selectedNodeId, activeExtensions, loadedTrees, crosswalkRevision, metaRevision, activeTreeId]
  )

  const matchingCards = useMemo(() => {
    if (!selectedNodeId || crosswalkRevision < 0) return []
    return inspectorContributions.filter(({ contrib }) => !contrib.predicate || contrib.predicate(selectedNodeId))
  }, [inspectorContributions, selectedNodeId, crosswalkRevision])

  // Live simulation cards: one per active extension that owns a binding driving the selection (automatic for every model)
  const liveCards = useMemo(() => {
    if (!selectedNodeId || crosswalkRevision < 0) return []
    const owners = new Set(getBindingsForEntity(selectedNodeId).map(b => b.ownerExtensionId))
    return activeExtensions.filter(ext => owners.has(ext.id))
  }, [activeExtensions, selectedNodeId, crosswalkRevision])

  // Same as clicking the item in the Explorer: a key with meshes selects and frames its first mesh
  const goTo = (crumb: EntityBreadcrumb) => {
    if (crumb.bounds) {
      setSelectedNodeId(crumb.id)
      setTargetBounds(crumb.bounds)
      return
    }
    const firstEntityId = getEntityIdsByStructure(crumb.id)[0]
    selectEntity(firstEntityId ?? crumb.id)
  }

  const crumbLink = (crumb: EntityBreadcrumb, content: React.ReactNode, title?: string, color = 'var(--text-interactive)') => (
    <span
      role="link"
      tabIndex={0}
      title={title}
      style={{ cursor: 'pointer', color, display: 'inline-flex', alignItems: 'center', gap: '2px', minWidth: 0 }}
      onClick={() => goTo(crumb)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          goTo(crumb)
        }
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.textDecoration = 'underline'
        // Same as hovering the Explorer row: highlight the key's meshes (and its tree row)
        if (!crumb.bounds) {
          const ids = getEntityIdsByStructure(crumb.id)
          if (ids.length > 0) hoverEntity(ids[0], ids)
        }
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.textDecoration = 'none'
        hoverEntity(null)
      }}
    >
      {content}
    </span>
  )

  const visibleDetails = useMemo(() => {
    if (!meta?.details) return []
    return meta.details.filter(row => !row.devOnly || import.meta.env.DEV)
  }, [meta])

  return (
    <PanelShell title="Inspector" settingsId="core.inspector">
      <div className="inspector-accent">
      {!meta || !selectedNodeId ? (
        <Note>Select an item in the Explorer or viewport to see its details.</Note>
      ) : (
        <>
          {/* Optional breadcrumbs + selection heading */}
          <div>
            {meta.breadcrumbs && meta.breadcrumbs.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '10px', fontSize: '12px', color: 'var(--text-secondary)' }}>
                {meta.breadcrumbs.map((crumb, i) => (
                  <React.Fragment key={`${crumb.id}-${i}`}>
                    {crumbLink(crumb, crumb.label, undefined, 'var(--accent-selection)')}
                    <span>/</span>
                  </React.Fragment>
                ))}
              </div>
            )}
            <h2 style={{ margin: 0, fontSize: '19px', fontWeight: 600, lineHeight: 1.25, color: 'var(--accent-selection)' }}>
              {meta.label}
            </h2>
            {meta.subtitle && (
              <div style={{ marginTop: '4px', fontSize: '12.5px', fontStyle: 'italic', color: 'var(--text-strong)' }}>
                {meta.subtitle}
              </div>
            )}
            {(meta.previous || meta.next) && (
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', marginTop: '12px', fontSize: '12px' }}>
                <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {meta.previous && crumbLink(meta.previous, <><ChevronLeft size={13} />{meta.previous.label}</>, `Previous: ${meta.previous.label}`)}
                </span>
                <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'right' }}>
                  {meta.next && crumbLink(meta.next, <>{meta.next.label}<ChevronRight size={13} /></>, `Next: ${meta.next.label}`)}
                </span>
              </div>
            )}
          </div>

          {/* Live simulation values driving this selection (from any model's bindings) */}
          {liveCards.map(ext => (
            <InspectorCard
              key={`${ext.id}.live`}
              id={`${ext.id}.live`}
              title={`${ext.name || ext.label || ext.id}: live`}
              icon={ext.icon}
              opens={ext.sidebarPanels?.[0]?.id}
              extension={ext}
            >
              <SimBindingsCard entityId={selectedNodeId} ownerExtensionId={ext.id} />
            </InspectorCard>
          ))}

          {/* Dynamic extension inspector contributions */}
          {matchingCards.map(({ contrib, ext }) => (
            <InspectorCard
              key={`${contrib.id}:${crosswalkRevision}`}
              id={contrib.id}
              title={contrib.label || contrib.id}
              icon={contrib.icon}
              opens={contrib.opens}
              extension={ext}
            >
              <contrib.component entityId={selectedNodeId} />
            </InspectorCard>
          ))}

          {matchingCards.length === 0 && liveCards.length === 0 && visibleDetails.length === 0 && (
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
    </PanelShell>
  )
}
