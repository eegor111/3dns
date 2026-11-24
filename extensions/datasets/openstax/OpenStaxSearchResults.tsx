/**
 * OpenStax extension bundle — CC-BY-NC-SA-4.0
 * Adapts openstax/osbooks-anatomy-physiology (public/data/text/openstax/).
 */
import React from 'react'
import { Crosshair } from 'lucide-react'
import { Note } from '../../components/controls'
import {
  hoverStructureByKey,
  refForMention,
  resolvePrimaryEntityForKey,
  selectStructureByKey
} from './openstaxLinks'
import type {
  OpenStaxSearchResults as OpenStaxSearchResultsData,
  OpenStaxTocSection,
  OpenStaxTocSectionEntry
} from './types'

const groupHeaderStyle: React.CSSProperties = {
  fontSize: '10.5px',
  fontWeight: 600,
  textTransform: 'uppercase',
  letterSpacing: '0.6px',
  color: 'var(--text-secondary)',
  marginTop: '4px'
}

const cardStyle: React.CSSProperties = {
  padding: '8px 10px',
  backgroundColor: 'var(--bg-secondary)',
  border: '1px solid var(--ui-border)',
  borderRadius: '4px',
  display: 'flex',
  flexDirection: 'column',
  gap: '5px'
}

const chipButtonStyle: React.CSSProperties = {
  background: 'var(--bg-header)',
  border: '1px solid var(--ui-border)',
  borderRadius: '3px',
  color: 'var(--text-interactive)',
  cursor: 'pointer',
  fontSize: '11px',
  padding: '2px 7px',
  textAlign: 'left',
  maxWidth: '100%',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap'
}

function formatSectionLabel(section: OpenStaxTocSection | undefined, fallbackId: string): string {
  if (!section) return fallbackId
  return section.kind === 'preface' ? section.title : `§${section.number} ${section.title}`
}

interface OpenStaxSearchResultsProps {
  query: string
  results: OpenStaxSearchResultsData
  tocById: Record<string, OpenStaxTocSectionEntry>
  indexStatus: 'idle' | 'loading' | 'ready' | 'error'
  indexError: string | null
  linksStatus: 'idle' | 'loading' | 'ready' | 'error'
  onOpenSection: (sectionId: string, query?: string) => void
  onOpenRef: (rawRef: string) => void
}

export const OpenStaxSearchResults: React.FC<OpenStaxSearchResultsProps> = ({
  query,
  results,
  tocById,
  indexStatus,
  indexError,
  linksStatus,
  onOpenSection,
  onOpenRef
}) => {
  const totalHits = results.sections.length + results.terms.length + results.targets.length
  const isLoadingAny = indexStatus === 'loading' || linksStatus === 'loading'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      {indexError && (
        <div style={{ fontSize: '11.5px', color: 'var(--text-danger)' }}>
          Could not load book index ({indexError}).
        </div>
      )}

      {totalHits === 0 && !isLoadingAny && (
        <Note>No matching OpenStax sections, index terms, or keys for &ldquo;{query.trim()}&rdquo;.</Note>
      )}

      {results.sections.length > 0 && (
        <>
          <div style={groupHeaderStyle}>Sections ({results.sections.length})</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            {results.sections.map((hit) => (
              <button
                key={hit.section.id}
                type="button"
                onClick={() => onOpenSection(hit.section.id)}
                style={{
                  ...cardStyle,
                  textAlign: 'left',
                  cursor: 'pointer',
                  gap: '2px'
                }}
              >
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-interactive)' }}>
                  {formatSectionLabel(hit.section, hit.section.id)}
                </span>
                {hit.breadcrumb && (
                  <span style={{ fontSize: '10.5px', color: 'var(--text-secondary)' }}>
                    {hit.breadcrumb}
                  </span>
                )}
              </button>
            ))}
          </div>
        </>
      )}

      {results.terms.length > 0 && (
        <>
          <div style={groupHeaderStyle}>Index Terms ({results.terms.length})</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {results.terms.map((hit) => {
              const targetSections = hit.sections.length > 0
                ? hit.sections.map(sec => ({ id: sec.id, label: formatSectionLabel(sec, sec.id) }))
                : hit.sectionIds.map(id => ({ id, label: formatSectionLabel(tocById[id]?.section, id) }))
              const singleTarget = targetSections.length === 1 ? targetSections[0] : null

              if (singleTarget) {
                return (
                  <button
                    key={hit.entry.term}
                    type="button"
                    onClick={() => onOpenSection(singleTarget.id, hit.entry.term)}
                    style={{
                      ...cardStyle,
                      textAlign: 'left',
                      cursor: 'pointer'
                    }}
                    title={`Open in ${singleTarget.label}`}
                  >
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px' }}>
                      <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-interactive)' }}>
                        {hit.entry.term}
                      </span>
                      <span style={{ fontSize: '10.5px', color: 'var(--text-secondary)', flexShrink: 0 }}>
                        {singleTarget.label}
                      </span>
                    </div>
                    {hit.preview && (
                      <div style={{ fontSize: '11.5px', lineHeight: 1.45, color: 'var(--text-secondary)' }}>
                        {hit.preview}
                      </div>
                    )}
                  </button>
                )
              }

              return (
                <div key={hit.entry.term} style={cardStyle}>
                  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-strong)' }}>
                      {hit.entry.term}
                    </span>
                    <span style={{ fontSize: '10.5px', color: 'var(--text-secondary)', flexShrink: 0 }}>
                      {targetSections.length} sections
                    </span>
                  </div>
                  {hit.preview && (
                    <div style={{ fontSize: '11.5px', lineHeight: 1.45, color: 'var(--text-secondary)' }}>
                      {hit.preview}
                    </div>
                  )}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '2px' }}>
                    {targetSections.map(sec => (
                      <button
                        key={sec.id}
                        type="button"
                        style={chipButtonStyle}
                        onClick={() => onOpenSection(sec.id, hit.entry.term)}
                        title={`Open ${sec.label}`}
                      >
                        {sec.label}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}

      {results.targets.length > 0 && (
        <>
          <div style={groupHeaderStyle}>Structure, Substance &amp; Topic Links ({results.targets.length})</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {results.targets.map((hit) => {
              const has3dEntity = hit.kind === 'key' && Boolean(resolvePrimaryEntityForKey(hit.id))
              const kindBadge = hit.kind === 'key' ? 'Key' : hit.kind === 'substance' ? 'Substance' : 'Topic'
              const displayLabel = hit.kind === 'topic' ? hit.id : hit.id.replace(/-/g, ' ')
              return (
                <div key={`${hit.kind}:${hit.id}`} style={cardStyle}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                      <span
                        style={{
                          fontSize: '9.5px',
                          fontWeight: 600,
                          textTransform: 'uppercase',
                          padding: '1px 5px',
                          borderRadius: '3px',
                          backgroundColor: 'color-mix(in srgb, var(--accent-selection) 14%, transparent)',
                          color: 'var(--text-primary)',
                          flexShrink: 0
                        }}
                      >
                        {kindBadge}
                      </span>
                      <span
                        style={{
                          fontSize: '12px',
                          fontWeight: 600,
                          color: 'var(--text-strong)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap'
                        }}
                        title={hit.id}
                      >
                        {displayLabel}
                      </span>
                    </div>
                    {has3dEntity && (
                      <button
                        type="button"
                        onMouseEnter={() => hoverStructureByKey(hit.id)}
                        onMouseLeave={() => hoverStructureByKey(null)}
                        onBlur={() => hoverStructureByKey(null)}
                        onClick={() => {
                          hoverStructureByKey(null)
                          selectStructureByKey(hit.id)
                        }}
                        style={{
                          ...chipButtonStyle,
                          color: 'var(--text-secondary)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          flexShrink: 0
                        }}
                        title="Select and focus in 3D"
                      >
                        <Crosshair size={11} />
                        <span>3D</span>
                      </button>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                    {hit.matches.slice(0, 4).map((match) => {
                      const tocSec = tocById[match.sectionId]?.section
                      const label = formatSectionLabel(tocSec, match.sectionId)
                      return (
                        <button
                          key={match.sectionId}
                          type="button"
                          style={chipButtonStyle}
                          onClick={() => onOpenRef(refForMention(match.sectionId, match.bestMention))}
                          title={`Open ${label} (${match.mentionCount} mention${match.mentionCount === 1 ? '' : 's'})`}
                        >
                          {label} ({match.mentionCount})
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}

      {isLoadingAny && (
        <Note>
          {indexStatus === 'loading' ? 'Loading OpenStax index…' : 'Loading structure/topic links…'}
        </Note>
      )}
    </div>
  )
}
