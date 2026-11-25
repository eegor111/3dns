import React, { useEffect, useMemo } from 'react'
import { BookOpen, Link2 } from 'lucide-react'
import { findRelatedSources, useTopicRegistry } from '@core/store'
import { ControlGroup, Note, Telemetry } from '@core/ui'
import { resolveWikidataKey, useWikidataStore } from './wikidataStore'

const linkStyle: React.CSSProperties = { color: 'var(--text-interactive)', textDecoration: 'none' }

const ExternalLink: React.FC<{ href: string; children: React.ReactNode; title?: string }> = ({
  href,
  children,
  title
}) => (
  <a
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    title={title}
    style={linkStyle}
    onMouseEnter={e => (e.currentTarget.style.textDecoration = 'underline')}
    onMouseLeave={e => (e.currentTarget.style.textDecoration = 'none')}
  >
    {children}
  </a>
)

/**
 * Inspector card for the standalone Wikidata dataset extension (CC0-1.0).
 * Displays Wikidata item link, short CC0 description, cross-referenced ontology IDs
 * (UBERON, FMA, TA2, TA98), and related topic sources.
 */
export const WikidataCard: React.FC<{ entityId: string }> = ({ entityId }) => {
  const status = useWikidataStore(s => s.status)
  const load = useWikidataStore(s => s.load)
  const structures = useWikidataStore(s => s.structures)
  const activeSearch = useTopicRegistry(s => s.activeSearch)

  useEffect(() => {
    void load()
  }, [load])

  const key = useMemo(() => resolveWikidataKey(entityId), [entityId])
  const entry = key ? structures[key] : undefined

  const topicHighlight = useMemo(
    () => (activeSearch ? useTopicRegistry.getState().getHighlightReasonForEntity(entityId) : undefined),
    [activeSearch, entityId]
  )

  const relatedSources = useMemo(() => {
    if (!entry?.wikidata || !key) return []
    return findRelatedSources({
      id: `structure:${key}`,
      wikidata: entry.wikidata,
      title: entry.name
    })
  }, [entry, key])

  if (status === 'loading' || status === 'idle') return <Note>Loading Wikidata…</Note>
  if (status === 'error') return <Note>Wikidata could not be loaded.</Note>
  if (!entry) return null

  const unreviewed = entry.review !== 'approved'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {topicHighlight && (
        <div
          style={{
            backgroundColor: 'color-mix(in srgb, var(--accent-active) 12%, transparent)',
            border: '1px solid var(--accent-active)',
            borderRadius: '4px',
            padding: '8px 10px'
          }}
        >
          <div
            style={{
              fontSize: '11px',
              fontWeight: 600,
              color: 'var(--accent-active)',
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
              marginBottom: '4px'
            }}
          >
            Topic Highlight · {topicHighlight.topicLabel}
          </div>
          <div style={{ fontSize: '12px', lineHeight: 1.45, color: 'var(--text-primary)' }}>
            {topicHighlight.why}
          </div>
        </div>
      )}

      {entry.description && (
        <p style={{ margin: 0, fontSize: '12.5px', lineHeight: 1.45, color: 'var(--text-primary)' }}>
          {entry.description.charAt(0).toUpperCase() + entry.description.slice(1)}
        </p>
      )}

      <ControlGroup title="External IDs" icon={Link2}>
        <Telemetry
          label="Wikidata"
          value={
            <ExternalLink href={`https://www.wikidata.org/wiki/${entry.wikidata}`}>
              {entry.wikidata}
            </ExternalLink>
          }
        />
        {entry.ids?.uberon && (
          <Telemetry
            label="UBERON"
            value={
              <ExternalLink href={`http://purl.obolibrary.org/obo/UBERON_${entry.ids.uberon}`}>
                UBERON:{entry.ids.uberon}
              </ExternalLink>
            }
          />
        )}
        {entry.ids?.fma && (
          <Telemetry
            label="FMA"
            value={
              <ExternalLink href={`https://purl.org/sig/ont/fma/fma${entry.ids.fma}`}>
                FMA:{entry.ids.fma}
              </ExternalLink>
            }
          />
        )}
        {entry.ids?.ta2 && (
          <Telemetry
            label="TA2"
            value={
              <ExternalLink href={`https://ta2viewer.openanatomy.org/?id=${entry.ids.ta2}`}>
                TA2:{entry.ids.ta2}
              </ExternalLink>
            }
          />
        )}
        {entry.ids?.ta98 && <Telemetry label="TA98" value={entry.ids.ta98} />}
        <Telemetry label="Match" value={entry.match} />
      </ControlGroup>

      {relatedSources.length > 0 && (
        <ControlGroup title={`Related on this Topic (${entry.wikidata})`} icon={BookOpen}>
          {relatedSources.map(src => (
            <div key={src.id} style={{ marginBottom: 6 }}>
              <div style={{ fontSize: '12px', fontWeight: 600 }}>
                {src.url ? <ExternalLink href={src.url}>{src.title}</ExternalLink> : src.title}
              </div>
              {src.authors && (
                <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                  {src.authors} {src.year ? `(${src.year})` : ''}
                </div>
              )}
            </div>
          ))}
        </ControlGroup>
      )}

      <Note>
        From{' '}
        <ExternalLink href={`https://www.wikidata.org/wiki/${entry.wikidata}`}>Wikidata</ExternalLink> (
        <ExternalLink href="https://creativecommons.org/publicdomain/zero/1.0/">CC0 1.0</ExternalLink>).
        {unreviewed ? ' Matched automatically; unreviewed.' : ''}
      </Note>
    </div>
  )
}
