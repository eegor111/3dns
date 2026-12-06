import React, { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { Note, Telemetry } from '@core/ui'
import { hoverEntity } from '@core/store'
import { findGroupArticle, resolveWikipediaKey, useWikipediaStore } from './wikipediaStore'
import type { WikipediaMention } from './wikipediaStore'
import { LinkedText } from './LinkedText'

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
  mentions?: WikipediaMention[]
}

/** Plain text with `=== Sub-heading ===` lines, shortened to a preview until expanded. */
const SectionText: React.FC<{
  text: string
  mentions?: WikipediaMention[]
  expanded: boolean
  onToggle: () => void
}> = ({ text, mentions, expanded, onToggle }) => {
  // Lines with their start offset in `text`, so mention offsets still line up.
  const lines: { text: string; offset: number }[] = []
  for (const m of text.matchAll(/[^\n]+/g)) lines.push({ text: m[0], offset: m.index ?? 0 })
  const paragraphCount = lines.filter(l => !SUBHEADING_RE.test(l.text)).length
  let shownParagraphs = 0
  const shown = expanded
    ? lines
    : lines.filter(l => {
        if (SUBHEADING_RE.test(l.text)) return shownParagraphs < PREVIEW_PARAGRAPHS
        shownParagraphs += 1
        return shownParagraphs <= PREVIEW_PARAGRAPHS
      })
  const hidden = paragraphCount - Math.min(paragraphCount, PREVIEW_PARAGRAPHS)

  return (
    <>
      {shown.map((line, i) => {
        const sub = SUBHEADING_RE.exec(line.text)
        return sub ? (
          <div key={i} style={{ ...paragraphStyle, fontWeight: 600, color: 'var(--text-strong)', marginTop: i > 0 ? '6px' : 0 }}>
            {sub[1]}
          </div>
        ) : (
          <p key={i} style={paragraphStyle}>
            <LinkedText text={line.text} offset={line.offset} mentions={mentions} />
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
  const articles = useWikipediaStore(s => s.articles)
  const loaded = useWikipediaStore(s => s.loaded)
  const loadArticle = useWikipediaStore(s => s.loadArticle)
  // Open item and "Show more" state, remembered only for the entity they were set on.
  const [openState, setOpenState] = useState<{ entityId: string; id: string | null } | null>(null)
  const [expandedState, setExpandedState] = useState<{ entityId: string; id: string } | null>(null)

  useEffect(() => {
    void load()
  }, [load])
  // Clear any 3D hover left by a linked name when the card closes.
  useEffect(() => () => hoverEntity(null), [])

  const key = useMemo(() => resolveWikipediaKey(entityId), [entityId])
  const link = key ? links[key] : undefined
  const groupArticle = useMemo(
    () => findGroupArticle(entityId, links, articles),
    [entityId, links, articles]
  )
  const article: { title: string; group?: string } | undefined =
    link && link.kind !== 'section' && articles[link.title] ? { title: link.title } : groupArticle

  const articleTitle = article?.title
  useEffect(() => {
    if (articleTitle) void loadArticle(articleTitle)
  }, [articleTitle, loadArticle])

  if (status === 'loading' || status === 'idle') return <Note>Loading Wikipedia…</Note>
  if (status === 'error') return <Note>Wikipedia data could not be loaded.</Note>

  if (!article && !link) return null

  const entry = article ? loaded[article.title] : undefined
  if (article && (entry === undefined || entry === 'loading')) return <Note>Loading Wikipedia…</Note>
  if (entry === 'error') return <Note>This Wikipedia article could not be loaded.</Note>
  const saved = typeof entry === 'object' ? entry : undefined

  const sectionItems: CardItem[] = (saved?.sections ?? []).map(s => ({
    id: `section:${s.heading}`,
    heading: s.heading,
    text: s.text,
    revid: saved?.sectionsRevid ?? null,
    mentions: s.mentions
  }))
  const overview: CardItem | null = saved?.text
    ? { id: 'overview', heading: 'Overview', text: saved.text, revid: saved.revid ?? null, mentions: saved.mentions }
    : null
  const items: CardItem[] = [
    ...sectionItems.slice(0, 1),
    ...(overview ? [overview] : []),
    ...sectionItems.slice(1)
  ]
  const openId = openState?.entityId === entityId ? openState.id : (items[0]?.id ?? null)
  const openItem = items.find(i => i.id === openId)
  const attributionRevid = openItem?.revid ?? saved?.revid ?? null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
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
              <div key={item.id} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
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
                    color: open ? 'var(--text-strong)' : 'var(--text-secondary)'
                  }}
                >
                  {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  {item.heading}
                </button>
                {open && (
                  <SectionText
                    text={item.text}
                    mentions={item.mentions}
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
            . Plain-text extract, matched automatically; underlined names are automatic matches.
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
