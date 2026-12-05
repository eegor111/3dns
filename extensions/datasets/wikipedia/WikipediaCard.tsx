import React, { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { Note, Telemetry } from '@core/ui'
import { findGroupArticle, resolveWikipediaKey, useWikipediaStore } from './wikipediaStore'

const wikiUrl = (title: string, section?: string) =>
  `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}${
    section ? '#' + encodeURIComponent(section.replace(/ /g, '_')) : ''
  }`

const linkStyle: React.CSSProperties = { color: 'var(--text-interactive)', textDecoration: 'none' }
const paragraphStyle: React.CSSProperties = {
  margin: 0,
  fontSize: '12.5px',
  lineHeight: 1.55,
  color: 'var(--text-primary)'
}
const SUBHEADING_RE = /^=+\s*(.*?)\s*=+$/
/** Paragraphs shown before "Show more" inside an open item */
const PREVIEW_PARAGRAPHS = 2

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

/** One collapsible item of the card: the overview or a priority section of the article. */
interface CardItem {
  id: string
  heading: string
  text: string
  revid: number | null
}

/** Plain text with `=== Sub-heading ===` lines, shortened to a preview until expanded. */
const SectionText: React.FC<{ text: string; expanded: boolean; onToggle: () => void }> = ({
  text,
  expanded,
  onToggle
}) => {
  const lines = text.split(/\n+/).filter(Boolean)
  const paragraphCount = lines.filter(l => !SUBHEADING_RE.test(l)).length
  let shownParagraphs = 0
  const shown = expanded
    ? lines
    : lines.filter(l => {
        if (SUBHEADING_RE.test(l)) return shownParagraphs < PREVIEW_PARAGRAPHS
        shownParagraphs += 1
        return shownParagraphs <= PREVIEW_PARAGRAPHS
      })
  const hidden = paragraphCount - Math.min(paragraphCount, PREVIEW_PARAGRAPHS)

  return (
    <>
      {shown.map((line, i) => {
        const sub = SUBHEADING_RE.exec(line)
        return sub ? (
          <div key={i} style={{ ...paragraphStyle, fontWeight: 600, marginTop: i > 0 ? '4px' : 0 }}>
            {sub[1]}
          </div>
        ) : (
          <p key={i} style={paragraphStyle}>
            {line}
          </p>
        )
      })}
      {hidden > 0 && (
        <button
          type="button"
          onClick={onToggle}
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
          {expanded ? 'Show less' : `Show more (${hidden} more paragraph${hidden > 1 ? 's' : ''})`}
        </button>
      )}
    </>
  )
}

/**
 * Inspector card for the standalone Wikipedia dataset extension (CC BY-SA 4.0).
 * Accordion: the top priority section (function / wiring / innervation, per article group) opens
 * first, the overview always comes next, then the other priority sections. One item open at a time.
 * Falls back to the nearest parent group's article for meshes without their own.
 */
export const WikipediaCard: React.FC<{ entityId: string }> = ({ entityId }) => {
  const status = useWikipediaStore(s => s.status)
  const load = useWikipediaStore(s => s.load)
  const links = useWikipediaStore(s => s.links)
  const texts = useWikipediaStore(s => s.texts)
  const sections = useWikipediaStore(s => s.sections)
  const licence = useWikipediaStore(s => s.licence)
  // Open item and "Show more" state, remembered only for the entity they were set on.
  const [openState, setOpenState] = useState<{ entityId: string; id: string | null } | null>(null)
  const [expandedState, setExpandedState] = useState<{ entityId: string; id: string } | null>(null)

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

  const articleSections = article ? sections[article.title] : undefined
  const sectionItems: CardItem[] = (articleSections?.sections ?? []).map(s => ({
    id: `section:${s.heading}`,
    heading: s.heading,
    text: s.text,
    revid: articleSections?.revid ?? null
  }))
  const overview: CardItem | null = article
    ? { id: 'overview', heading: 'Overview', text: article.text.text, revid: article.text.revid }
    : null
  const items: CardItem[] = [
    ...sectionItems.slice(0, 1),
    ...(overview ? [overview] : []),
    ...sectionItems.slice(1)
  ]
  const openId = openState?.entityId === entityId ? openState.id : (items[0]?.id ?? null)
  const openItem = items.find(i => i.id === openId)
  const attributionRevid = openItem?.revid ?? article?.text.revid ?? null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {article ? (
        <>
          {article.group && (
            <Note>
              No dedicated Wikipedia article yet. Showing its parent group,{' '}
              <strong>{article.group}</strong>:
            </Note>
          )}
          {items.map(item => {
            const open = item.id === openId
            const expanded = expandedState?.entityId === entityId && expandedState.id === item.id
            return (
              <div key={item.id} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenState({ entityId, id: open ? null : item.id })}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    cursor: 'pointer',
                    fontSize: '12px',
                    fontWeight: 600,
                    color: open ? 'var(--text-primary)' : 'var(--text-secondary)'
                  }}
                >
                  {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  {item.heading}
                </button>
                {open && (
                  <SectionText
                    text={item.text}
                    expanded={expanded}
                    onToggle={() => setExpandedState(expanded ? null : { entityId, id: item.id })}
                  />
                )}
              </div>
            )
          })}
          <Note>
            From the Wikipedia article{' '}
            <ExternalLink
              href={
                attributionRevid
                  ? `https://en.wikipedia.org/w/index.php?oldid=${attributionRevid}`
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
