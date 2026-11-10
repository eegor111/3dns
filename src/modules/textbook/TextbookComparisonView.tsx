import { useState, useEffect } from 'react'
import { CheckCircle2, AlertTriangle, Crosshair, ExternalLink, GitCompare } from 'lucide-react'
import { useStore } from '../../store/useStore'
import { hierarchyData } from '../../store/entityRegistry'
import { findNodeAndPath } from '../../utils/treeUtils'
import { FlagButton } from '../../components/FlagDialog'

export interface SourceClaim {
  id: string
  name: string
  citation: string
  url: string
}

export interface ComparisonAgreement {
  id: string
  heading: string
  statement: string
  structures: string[]
  sourceAClaim: string
  sourceBClaim: string
}

export interface ComparisonDiscrepancy {
  id: string
  heading: string
  statement: string
  discrepancyType: string
  structures: string[]
  sourceAClaim: string
  sourceBClaim: string
  flagged: boolean
  flagDetail?: string
}

export interface CrossSourceComparison {
  topicId: string
  topicLabel: string
  sourceA: SourceClaim
  sourceB: SourceClaim
  agreements: ComparisonAgreement[]
  discrepancies: ComparisonDiscrepancy[]
}

export const TextbookComparisonView = () => {
  const [comparisons, setComparisons] = useState<CrossSourceComparison[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [activeItem, setActiveItem] = useState<string | null>(null)

  const setSelectedNodeId = useStore(s => s.setSelectedNodeId)
  const setTargetBounds = useStore(s => s.setTargetBounds)
  const setMarkedEntityIds = useStore(s => s.setMarkedEntityIds)
  const markedEntityIds = useStore(s => s.markedEntityIds)

  useEffect(() => {
    let isMounted = true
    fetch('/data/textbooks/cross_source_comparisons.json')
      .then(res => res.json())
      .then((data: CrossSourceComparison[]) => {
        if (!isMounted) return
        setComparisons(data)
        setStatus('ready')
        if (data[0]?.agreements[0]) {
          setActiveItem(data[0].agreements[0].id)
          setMarkedEntityIds(data[0].agreements[0].structures)
        }
      })
      .catch(err => {
        console.error('Failed to load textbook comparisons:', err)
        if (isMounted) setStatus('error')
      })

    return () => {
      isMounted = false
    }
  }, [setMarkedEntityIds])

  const handleSelectStructures = (structures: string[], id: string) => {
    setActiveItem(id)
    setMarkedEntityIds(structures)
  }

  const handleFocusStructure = (entityId: string) => {
    const nodeInfo = findNodeAndPath(hierarchyData, entityId)
    if (nodeInfo?.node?.center) {
      setTargetBounds({
        center: nodeInfo.node.center,
        radius: nodeInfo.node.radius || 0.1
      })
    }
    setSelectedNodeId(entityId)
  }

  if (status === 'loading') {
    return (
      <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '13px' }}>
        Loading textbook comparison data…
      </div>
    )
  }

  if (status === 'error' || comparisons.length === 0) {
    return (
      <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '13px' }}>
        Could not load cross-source comparisons.
      </div>
    )
  }

  const comp = comparisons[0]

  return (
    <div style={{ maxWidth: '920px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Overview Banner */}
      <div
        style={{
          padding: '14px 16px',
          borderRadius: '6px',
          backgroundColor: 'var(--bg-shell)',
          border: '1px solid var(--ui-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <GitCompare size={16} color="var(--accent-active)" />
            <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
              Cross-Source Analysis: {comp.topicLabel}
            </h2>
          </div>
          <span
            style={{
              fontSize: '11px',
              fontFamily: 'monospace',
              padding: '2px 6px',
              borderRadius: '3px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--ui-border)',
              color: 'var(--text-secondary)'
            }}
          >
            {comp.topicId}
          </span>
        </div>

        <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Side-by-side comparison between two independent peer-reviewed open textbooks. Machine cross-matching
          identifies scientific consensus and highlights discrepancies in anatomical resolution or terminology.
        </p>

        {/* Source Badges */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '4px' }}>
          <div
            style={{
              padding: '8px 10px',
              borderRadius: '4px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--ui-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}
          >
            <div>
              <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                {comp.sourceA.name}
              </div>
              <div style={{ fontSize: '10.5px', color: 'var(--text-secondary)' }}>
                {comp.sourceA.citation}
              </div>
            </div>
            <a
              href={comp.sourceA.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--text-interactive)' }}
              title="View source"
            >
              <ExternalLink size={12} />
            </a>
          </div>

          <div
            style={{
              padding: '8px 10px',
              borderRadius: '4px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--ui-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}
          >
            <div>
              <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                {comp.sourceB.name}
              </div>
              <div style={{ fontSize: '10.5px', color: 'var(--text-secondary)' }}>
                {comp.sourceB.citation}
              </div>
            </div>
            <a
              href={comp.sourceB.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--text-interactive)' }}
              title="View source"
            >
              <ExternalLink size={12} />
            </a>
          </div>
        </div>
      </div>

      {/* Agreements Section */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <CheckCircle2 size={15} color="var(--accent-success)" />
          <h3 style={{ margin: 0, fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
            Points of Scientific Consensus ({comp.agreements.length})
          </h3>
        </div>

        {comp.agreements.map(agree => {
          const isSelected = activeItem === agree.id
          return (
            <div
              key={agree.id}
              onClick={() => handleSelectStructures(agree.structures, agree.id)}
              style={{
                padding: '14px 16px',
                borderRadius: '6px',
                border: isSelected ? '1px solid var(--accent-active)' : '1px solid var(--ui-border)',
                backgroundColor: isSelected
                  ? 'color-mix(in srgb, var(--accent-active) 4%, var(--bg-elevated))'
                  : 'var(--bg-elevated)',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  {agree.heading}
                </span>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span
                    style={{
                      fontSize: '10.5px',
                      color: 'var(--accent-success)',
                      backgroundColor: 'color-mix(in srgb, var(--accent-success) 12%, transparent)',
                      padding: '1px 6px',
                      borderRadius: '3px',
                      fontWeight: 500
                    }}
                  >
                    Agreed by both textbooks
                  </span>

                  <FlagButton
                    targetType="source_comparison"
                    targetId={agree.id}
                    targetLabel={agree.heading}
                    sourceId="openstax_vs_boundless"
                    sourceTitle="OpenStax vs Boundless Consensus"
                    currentValue={agree.statement}
                    buttonStyle="pill"
                  />
                </div>
              </div>

              <p style={{ margin: 0, fontSize: '12.5px', lineHeight: 1.5, color: 'var(--text-primary)' }}>
                {agree.statement}
              </p>

              {/* Side-by-side claim quotes */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '11.5px' }}>
                <div
                  style={{
                    padding: '8px 10px',
                    backgroundColor: 'var(--bg-shell)',
                    borderRadius: '4px',
                    borderLeft: '2px solid var(--accent-active)'
                  }}
                >
                  <strong style={{ display: 'block', marginBottom: '2px', color: 'var(--text-primary)' }}>
                    OpenStax Formulation:
                  </strong>
                  <span style={{ color: 'var(--text-secondary)' }}>{agree.sourceAClaim}</span>
                </div>

                <div
                  style={{
                    padding: '8px 10px',
                    backgroundColor: 'var(--bg-shell)',
                    borderRadius: '4px',
                    borderLeft: '2px solid var(--accent-active)'
                  }}
                >
                  <strong style={{ display: 'block', marginBottom: '2px', color: 'var(--text-primary)' }}>
                    Boundless Formulation:
                  </strong>
                  <span style={{ color: 'var(--text-secondary)' }}>{agree.sourceBClaim}</span>
                </div>
              </div>

              {/* Linked Structures */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginTop: '2px' }}>
                <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Associated Structures:</span>
                {agree.structures.map(entityId => {
                  const isMarked = markedEntityIds.includes(entityId)
                  return (
                    <button
                      key={entityId}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleFocusStructure(entityId)
                      }}
                      style={{
                        background: isMarked
                          ? 'color-mix(in srgb, var(--accent-active) 18%, transparent)'
                          : 'var(--bg-input)',
                        border: isMarked
                          ? '1px solid var(--accent-active)'
                          : '1px solid var(--ui-border-input)',
                        color: isMarked ? 'var(--accent-active)' : 'var(--text-primary)',
                        borderRadius: '3px',
                        padding: '2px 7px',
                        fontSize: '11px',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                      title="Click to focus camera in 3D"
                    >
                      <span>{entityId}</span>
                      <Crosshair size={10} />
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>

      {/* Discrepancies & Divergences Section */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <AlertTriangle size={15} color="var(--accent-alert)" />
          <h3 style={{ margin: 0, fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
            Points of Divergence &amp; Granularity ({comp.discrepancies.length})
          </h3>
        </div>

        {comp.discrepancies.map(disc => {
          const isSelected = activeItem === disc.id
          return (
            <div
              key={disc.id}
              onClick={() => handleSelectStructures(disc.structures, disc.id)}
              style={{
                padding: '14px 16px',
                borderRadius: '6px',
                border: isSelected ? '1px solid var(--accent-alert)' : '1px solid var(--ui-border)',
                backgroundColor: isSelected
                  ? 'color-mix(in srgb, var(--accent-alert) 4%, var(--bg-elevated))'
                  : 'var(--bg-elevated)',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--accent-alert)' }}>
                  {disc.heading}
                </span>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span
                    style={{
                      fontSize: '10px',
                      textTransform: 'uppercase',
                      padding: '1px 6px',
                      borderRadius: '3px',
                      backgroundColor: 'color-mix(in srgb, var(--accent-alert) 18%, transparent)',
                      color: 'var(--accent-alert)',
                      fontWeight: 600
                    }}
                  >
                    {disc.discrepancyType.replace('_', ' ')}
                  </span>

                  <FlagButton
                    targetType="source_comparison"
                    targetId={disc.id}
                    targetLabel={disc.heading}
                    sourceId="openstax_vs_boundless"
                    sourceTitle="OpenStax vs Boundless Divergence"
                    currentValue={disc.statement}
                    buttonStyle="pill"
                  />
                </div>
              </div>

              <p style={{ margin: 0, fontSize: '12.5px', lineHeight: 1.5, color: 'var(--text-primary)' }}>
                {disc.statement}
              </p>

              {/* Side-by-side comparison cards */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '11.5px' }}>
                <div
                  style={{
                    padding: '8px 10px',
                    backgroundColor: 'var(--bg-shell)',
                    borderRadius: '4px',
                    borderLeft: '2px solid var(--accent-alert)'
                  }}
                >
                  <strong style={{ display: 'block', marginBottom: '2px', color: 'var(--text-primary)' }}>
                    OpenStax:
                  </strong>
                  <span style={{ color: 'var(--text-secondary)' }}>{disc.sourceAClaim}</span>
                </div>

                <div
                  style={{
                    padding: '8px 10px',
                    backgroundColor: 'var(--bg-shell)',
                    borderRadius: '4px',
                    borderLeft: '2px solid var(--accent-alert)'
                  }}
                >
                  <strong style={{ display: 'block', marginBottom: '2px', color: 'var(--text-primary)' }}>
                    Boundless:
                  </strong>
                  <span style={{ color: 'var(--text-secondary)' }}>{disc.sourceBClaim}</span>
                </div>
              </div>

              {disc.flagDetail && (
                <div
                  style={{
                    fontSize: '11px',
                    color: 'var(--text-secondary)',
                    backgroundColor: 'color-mix(in srgb, var(--accent-alert) 8%, transparent)',
                    padding: '6px 8px',
                    borderRadius: '3px'
                  }}
                >
                  <strong>Cross-Check Finding: </strong> {disc.flagDetail}
                </div>
              )}

              {/* Structures */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginTop: '2px' }}>
                <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Affected Structures:</span>
                {disc.structures.map(entityId => {
                  const isMarked = markedEntityIds.includes(entityId)
                  return (
                    <button
                      key={entityId}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleFocusStructure(entityId)
                      }}
                      style={{
                        background: isMarked
                          ? 'color-mix(in srgb, var(--accent-alert) 18%, transparent)'
                          : 'var(--bg-input)',
                        border: isMarked
                          ? '1px solid var(--accent-alert)'
                          : '1px solid var(--ui-border-input)',
                        color: isMarked ? 'var(--accent-alert)' : 'var(--text-primary)',
                        borderRadius: '3px',
                        padding: '2px 7px',
                        fontSize: '11px',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                      title="Click to focus camera in 3D"
                    >
                      <span>{entityId}</span>
                      <Crosshair size={10} />
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
