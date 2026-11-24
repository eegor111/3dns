import React, { useEffect, useMemo, useState } from 'react'
import { Link2, BookOpen } from 'lucide-react'
import { hierarchyData } from '../../store/entityRegistry'
import { findNodeAndPath } from '../../utils/treeUtils'
import { ControlGroup, Note, Telemetry } from '../../components/controls'
import { useKnowledgeStore, findGroupArticle } from './knowledgeStore'
import { findRelatedSources, useTopicRegistry } from '../../store/topicRegistry'

/**
 * Summary and links for the selected entity's structure (ADR 0003).
 * Every text shows where it comes from; machine matches say they are unreviewed.
 */

const wikiUrl = (title: string, section?: string) =>
  `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}${section ? '#' + encodeURIComponent(section.replace(/ /g, '_')) : ''}`

const linkStyle: React.CSSProperties = { color: 'var(--text-interactive)', textDecoration: 'none' }

const ExternalLink: React.FC<{ href: string; children: React.ReactNode; title?: string }> = ({ href, children, title }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" title={title} style={linkStyle}
    onMouseEnter={e => (e.currentTarget.style.textDecoration = 'underline')}
    onMouseLeave={e => (e.currentTarget.style.textDecoration = 'none')}>
    {children}
  </a>
)

export const KnowledgeCard: React.FC<{ entityId: string }> = ({ entityId }) => {
  const status = useKnowledgeStore(s => s.status)
  const load = useKnowledgeStore(s => s.load)
  const structures = useKnowledgeStore(s => s.structures)
  const wikipedia = useKnowledgeStore(s => s.wikipedia)
  const licence = useKnowledgeStore(s => s.wikipediaLicence)
  // "Show more" belongs to one entity; selecting another collapses it again
  const [expandedFor, setExpandedFor] = useState<string | null>(null)
  const expanded = expandedFor === entityId

  useEffect(() => { load() }, [load])

  const key = useMemo(() => findNodeAndPath(hierarchyData, entityId)?.node?.structure as string | undefined, [entityId])
  const row = key ? structures[key] : undefined
  // Select the stable `activeSearch`, then derive. Selecting getHighlightReasonForEntity(...) directly
  // returned a new object on every render, which made React re-render forever ("Maximum update depth").
  const activeSearch = useTopicRegistry(s => s.activeSearch)
  const topicHighlight = useMemo(
    () => (activeSearch ? useTopicRegistry.getState().getHighlightReasonForEntity(entityId) : undefined),
    [activeSearch, entityId]
  )
  const groupArticle = useMemo(() => findGroupArticle(entityId, structures, wikipedia), [entityId, structures, wikipedia])

  const relatedSources = useMemo(() => {
    if (!row?.wikidata) return []
    return findRelatedSources({
      id: `structure:${key}`,
      wikidata: row.wikidata,
      title: row.name
    })
  }, [row, key])

  if (status === 'loading' || status === 'idle') return <Note>Loading…</Note>
  if (status === 'error') return <Note>Knowledge data could not be loaded.</Note>
  if (!row) return null

  const wiki = row.wikipedia
  const ownText = wiki && wiki.kind !== 'section' ? wikipedia[wiki.title] : undefined
  // No text of its own: the nearest group's article, labelled as being about the group
  const article = ownText && wiki
    ? { title: wiki.title, text: ownText, group: undefined as string | undefined }
    : groupArticle
  const text = article?.text
  const paragraphs = text ? text.text.split(/\n+/).filter(Boolean) : []
  const shown = expanded ? paragraphs : paragraphs.slice(0, 1)
  const unreviewed = row.review !== 'approved' && !!row.match && row.match !== 'none'

  return (
    <>
      {topicHighlight && (
        <div style={{
          backgroundColor: 'color-mix(in srgb, var(--accent-active) 12%, transparent)',
          border: '1px solid var(--accent-active)',
          borderRadius: '4px',
          padding: '8px 10px',
          marginBottom: '10px'
        }}>
          <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--accent-active)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
            Topic Highlight · {topicHighlight.topicLabel}
          </div>
          <div style={{ fontSize: '12px', lineHeight: 1.45, color: 'var(--text-primary)', marginBottom: '4px' }}>
            {topicHighlight.why}
          </div>
          {topicHighlight.sourceTitles && topicHighlight.sourceTitles.length > 0 && (
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
              Sources: {topicHighlight.sourceTitles.join('; ')}
            </div>
          )}
        </div>
      )}
      <div>
        {unreviewed && (
          <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: 6 }}>
            Matched automatically
          </div>
        )}
        {text ? (
          <div style={{ padding: '4px 0 8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {article?.group && (
              <Note>
                {row.description ? <>{row.name}: {row.description} (Wikidata). </> : null}
                No Wikipedia article for {row.name} yet. From the article about its group, <strong>{article.group}</strong>:
              </Note>
            )}
            {shown.map((p, i) => (
              <p key={i} style={{ margin: 0, fontSize: '12.5px', lineHeight: 1.55, color: 'var(--text-primary)' }}>{p}</p>
            ))}
            {paragraphs.length > 1 && (
              <button onClick={() => setExpandedFor(expanded ? null : entityId)}
                style={{ alignSelf: 'flex-start', background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: '12px', ...linkStyle }}>
                {expanded ? 'Show less' : `Show more (${paragraphs.length - 1} more paragraph${paragraphs.length > 2 ? 's' : ''})`}
              </button>
            )}
            <Note>
              From the Wikipedia article{' '}
              <ExternalLink href={text.revid ? `https://en.wikipedia.org/w/index.php?oldid=${text.revid}` : wikiUrl(article!.title)}
                title="The exact version this text was copied from">
                “{article!.title}”
              </ExternalLink>
              {licence && <>, <ExternalLink href={licence.url}>{licence.licence}</ExternalLink></>}. Lead section, formatting removed.
            </Note>
          </div>
        ) : row.description ? (
          <Note title={row.description.charAt(0).toUpperCase() + row.description.slice(1)}>
            Short description from <ExternalLink href={`https://www.wikidata.org/wiki/${row.wikidata}`}>Wikidata</ExternalLink> (CC0). No Wikipedia summary yet.
          </Note>
        ) : (
          <Note>No summary yet for {row.name}.</Note>
        )}
      </div>

      <ControlGroup title="Read more · IDs from Wikidata" icon={Link2}>
        {wiki && (
          <Telemetry label="Wikipedia" value={
            <ExternalLink href={wikiUrl(wiki.title, wiki.section)}>
              {wiki.kind === 'section' ? `${wiki.title} › ${wiki.section}` : wiki.title}
            </ExternalLink>
          } />
        )}
        {row.wikidata && <Telemetry label="Wikidata" value={<ExternalLink href={`https://www.wikidata.org/wiki/${row.wikidata}`}>{row.wikidata}</ExternalLink>} />}
        {row.ids?.uberon && <Telemetry label="UBERON" value={<ExternalLink href={`http://purl.obolibrary.org/obo/UBERON_${row.ids.uberon}`}>{row.ids.uberon}</ExternalLink>} />}
        {row.ids?.ta2 && <Telemetry label="TA2" value={<ExternalLink href={`https://ta2viewer.openanatomy.org/?id=${row.ids.ta2}`}>{row.ids.ta2}</ExternalLink>} />}
        {row.ids?.fma && <Telemetry label="FMA" value={<ExternalLink href={`https://purl.org/sig/ont/fma/fma${row.ids.fma}`}>{row.ids.fma}</ExternalLink>} />}
        <Telemetry label="Radiopaedia" value={<ExternalLink href={`https://radiopaedia.org/search?q=${encodeURIComponent(row.name)}`} title="Search results, not a matched article">Search</ExternalLink>} />
        {unreviewed && (
          <Note>These links were matched by a script and haven't been checked by a person yet.</Note>
        )}
      </ControlGroup>

      {relatedSources.length > 0 && (
        <ControlGroup title={`Related on this Topic (${row.wikidata})`} icon={BookOpen}>
          {relatedSources.map(src => (
            <div key={src.id} style={{ marginBottom: 6 }}>
              <div style={{ fontSize: '12px', fontWeight: 600 }}>
                {src.url ? (
                  <ExternalLink href={src.url}>{src.title}</ExternalLink>
                ) : (
                  src.title
                )}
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
    </>
  )
}
