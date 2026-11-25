import React, { useEffect, useMemo, useState } from 'react'
import { Note, Telemetry } from '@core/ui'
import { findGroupArticle, resolveWikipediaKey, useWikipediaStore } from './wikipediaStore'

const wikiUrl = (title: string, section?: string) =>
  `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}${
    section ? '#' + encodeURIComponent(section.replace(/ /g, '_')) : ''
  }`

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
 * Inspector card for the standalone Wikipedia dataset extension (CC BY-SA 4.0).
 * Shows the article summary (or nearest group fallback for meshes) with exact revision attribution.
 */
export const WikipediaCard: React.FC<{ entityId: string }> = ({ entityId }) => {
  const status = useWikipediaStore(s => s.status)
  const load = useWikipediaStore(s => s.load)
  const links = useWikipediaStore(s => s.links)
  const texts = useWikipediaStore(s => s.texts)
  const licence = useWikipediaStore(s => s.licence)
  const [expandedFor, setExpandedFor] = useState<string | null>(null)
  const expanded = expandedFor === entityId

  useEffect(() => {
    void load()
  }, [load])

  const key = useMemo(() => resolveWikipediaKey(entityId), [entityId])
  const link = key ? links[key] : undefined
  const groupArticle = useMemo(
    () => findGroupArticle(entityId, links, texts),
    [entityId, links, texts]
  )

  if (status === 'loading' || status === 'idle') return <Note>Loading Wikipedia…</Note>
  if (status === 'error') return <Note>Wikipedia data could not be loaded.</Note>

  const ownText = link && link.kind !== 'section' ? texts[link.title] : undefined
  const article =
    ownText && link
      ? { title: link.title, text: ownText, group: undefined as string | undefined }
      : groupArticle

  if (!article && !link) return null

  const paragraphs = article?.text ? article.text.text.split(/\n+/).filter(Boolean) : []
  const shown = expanded ? paragraphs : paragraphs.slice(0, 1)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {article ? (
        <>
          {article.group && (
            <Note>
              No dedicated Wikipedia article yet. Showing summary for its parent group,{' '}
              <strong>{article.group}</strong>:
            </Note>
          )}
          {shown.map((p, i) => (
            <p key={i} style={{ margin: 0, fontSize: '12.5px', lineHeight: 1.55, color: 'var(--text-primary)' }}>
              {p}
            </p>
          ))}
          {paragraphs.length > 1 && (
            <button
              type="button"
              onClick={() => setExpandedFor(expanded ? null : entityId)}
              style={{
                alignSelf: 'flex-start',
                background: 'none',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                fontSize: '12px',
                ...linkStyle
              }}
            >
              {expanded
                ? 'Show less'
                : `Show more (${paragraphs.length - 1} more paragraph${paragraphs.length > 2 ? 's' : ''})`}
            </button>
          )}
          <Note>
            From the Wikipedia article{' '}
            <ExternalLink
              href={
                article.text.revid
                  ? `https://en.wikipedia.org/w/index.php?oldid=${article.text.revid}`
                  : wikiUrl(article.title)
              }
              title="The exact version this text was copied from"
            >
              “{article.title}”
            </ExternalLink>
            {licence && (
              <>
                , <ExternalLink href={licence.url}>{licence.licence}</ExternalLink>
              </>
            )}
            . Plain-text extract, matched automatically.
          </Note>
        </>
      ) : null}

      {link && (
        <Telemetry
          label="Article"
          value={
            <ExternalLink href={wikiUrl(link.title, link.section)}>
              {link.kind === 'section' && link.section ? `${link.title} › ${link.section}` : link.title}
            </ExternalLink>
          }
        />
      )}
    </div>
  )
}
