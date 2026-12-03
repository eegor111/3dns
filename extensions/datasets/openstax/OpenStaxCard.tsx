/**
 * OpenStax extension bundle — CC-BY-NC-SA-4.0
 * Adapts openstax/osbooks-anatomy-physiology (public/data/text/openstax/).
 */
import React, { useEffect, useMemo, useState } from 'react'
import { ArrowRight, BookOpen } from 'lucide-react'
import { FlagButton } from '@core/ui'
import { List, ListItem, Note } from '@core/ui'
import { useLayoutStore } from '@core/store'
import { extractSnippetForSection, getStructureKeyForEntity } from './openstaxLinks'
import { flattenTocSections, useOpenStaxStore } from './openstaxStore'
import { hierarchyData } from '@core/store'
import { findNodeAndPath } from '@core/store'

const DEFAULT_BOOK_URL = 'https://openstax.org/details/books/anatomy-and-physiology-2e'
const DEFAULT_LICENCE = 'CC BY-NC-SA 4.0'
const DEFAULT_LICENCE_URL = 'https://creativecommons.org/licenses/by-nc-sa/4.0/'

const externalLinkStyle: React.CSSProperties = {
  color: 'var(--text-interactive)',
  textDecoration: 'none'
}

/** Inspector card showing the highest-ranked OpenStax textbook excerpt for the selected structure. */
export const OpenStaxCard: React.FC<{ entityId: string }> = ({ entityId }) => {
  const matchesByKey = useOpenStaxStore(s => s.matchesByKey)
  const structureKey = useMemo(
    () => getStructureKeyForEntity(entityId, matchesByKey),
    [entityId, matchesByKey]
  )

  const linksStatus = useOpenStaxStore(s => s.linksStatus)
  const linksError = useOpenStaxStore(s => s.linksError)
  const linksMeta = useOpenStaxStore(s => s.linksMeta)
  const sectionsById = useOpenStaxStore(s => s.sectionsById)
  const loadingSectionIds = useOpenStaxStore(s => s.loadingSectionIds)
  const sectionErrors = useOpenStaxStore(s => s.sectionErrors)
  const loadLinks = useOpenStaxStore(s => s.loadLinks)
  const loadSection = useOpenStaxStore(s => s.loadSection)
  const openPanel = useLayoutStore(s => s.openPanel)
  const toc = useOpenStaxStore(s => s.toc)
  const loadToc = useOpenStaxStore(s => s.loadToc)
  // "Show all lessons" belongs to one entity; selecting another collapses it again
  const [allLessonsFor, setAllLessonsFor] = useState<string | null>(null)
  const tocById = useMemo(() => new Map(flattenTocSections(toc).map(sec => [sec.id, sec])), [toc])

  useEffect(() => {
    void loadToc()
  }, [loadToc])

  useEffect(() => {
    void loadLinks()
  }, [loadLinks])

  const matches = structureKey ? matchesByKey[structureKey] : undefined
  const topMatch = matches?.[0]
  // Prefer 3D node name when selected via mesh, else textbook term label, else canonical key
  const structureName = useMemo(
    () => findNodeAndPath(hierarchyData, entityId)?.node?.name ?? topMatch?.bestMention?.term ?? structureKey,
    [entityId, topMatch, structureKey]
  )

  useEffect(() => {
    if (linksStatus !== 'ready' || !topMatch) return
    if (!sectionsById[topMatch.sectionId] && !loadingSectionIds[topMatch.sectionId]) {
      void loadSection(topMatch.sectionId)
    }
  }, [linksStatus, topMatch, sectionsById, loadingSectionIds, loadSection])

  const section = topMatch ? sectionsById[topMatch.sectionId] : undefined
  const snippet = useMemo(
    () => (section && topMatch ? extractSnippetForSection(section, topMatch.mentions) : null),
    [section, topMatch]
  )

  if (!structureKey) return null
  if (linksStatus === 'idle' || linksStatus === 'loading') {
    return <Note>Loading OpenStax references…</Note>
  }
  if (linksStatus === 'error') {
    return <Note>OpenStax links could not be loaded{linksError ? ` (${linksError})` : ''}.</Note>
  }
  if (!matches || matches.length === 0 || !topMatch) {
    return <Note>No OpenStax Anatomy and Physiology 2e mention for this structure yet.</Note>
  }

  const sectionError = sectionErrors[topMatch.sectionId]
  if (!section && sectionError) {
    return <Note>Could not load OpenStax excerpt ({sectionError}).</Note>
  }
  if (!section) {
    return <Note>Loading OpenStax excerpt…</Note>
  }

  const sectionTitle = section.kind === 'preface'
    ? section.title
    : `§${section.number} ${section.title}`
  const targetRef = snippet?.ref ?? topMatch.sectionId
  const bookUrl = section.source.bookUrl || linksMeta?.bookUrl || DEFAULT_BOOK_URL
  const licenceLabel = section.licence?.replace(/-/g, ' ') || linksMeta?.licence?.replace(/-/g, ' ') || DEFAULT_LICENCE
  const licenceUrl = section.licenceUrl || linksMeta?.licenceUrl || DEFAULT_LICENCE_URL

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11.5px', fontWeight: 600, color: 'var(--text-strong)', minWidth: 0 }}>
          <BookOpen size={12} color="var(--text-secondary)" style={{ flexShrink: 0 }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={sectionTitle}>
            {sectionTitle}
          </span>
        </div>
        <span style={{ fontSize: '10.5px', color: 'var(--text-secondary)', flexShrink: 0 }}>
          {snippet?.contextLabel
            ? `${snippet.contextLabel} · ${matches.length} sec.`
            : `${matches.length} section${matches.length === 1 ? '' : 's'}`}
        </span>
      </div>

      {snippet ? (
        <p style={{ margin: 0, fontSize: '12px', lineHeight: 1.55, color: 'var(--text-primary)' }}>
          {snippet.text.slice(0, snippet.highlightStart)}
          <mark
            style={{
              backgroundColor: 'color-mix(in srgb, var(--accent-selection) 18%, transparent)',
              color: 'var(--text-strong)',
              padding: '0 2px',
              borderRadius: '2px',
              fontWeight: 500
            }}
          >
            {snippet.text.slice(snippet.highlightStart, snippet.highlightEnd)}
          </mark>
          {snippet.text.slice(snippet.highlightEnd)}
        </p>
      ) : (
        <Note>Mentioned {topMatch.mentionCount} time{topMatch.mentionCount === 1 ? '' : 's'} in this section.</Note>
      )}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        <button
          type="button"
          onClick={() => openPanel('openstax', targetRef)}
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
          onMouseEnter={(e) => { e.currentTarget.style.textDecoration = 'underline' }}
          onMouseLeave={(e) => { e.currentTarget.style.textDecoration = 'none' }}
        >
          <span>Read more in OpenStax</span>
          <ArrowRight size={12} />
        </button>
        <FlagButton
          targetType="structure_mention"
          targetId={targetRef}
          targetLabel={`${structureName} in OpenStax ${sectionTitle}`}
          fieldPath="openstax.links"
          sourceId="openstax"
          sourceTitle={sectionTitle}
          sourceUrl={bookUrl}
          currentValue={snippet ? `${snippet.mention.surface} -> ${structureName} (${structureKey})` : `${structureName} (${structureKey})`}
          buttonStyle="icon"
        />
      </div>

      {matches.length > 1 && (
        <div>
          <div style={{ fontSize: '11px', color: 'var(--text-secondary)', margin: '2px 0 4px' }}>
            Lessons mentioning {structureName} ({matches.length}) · best match first
          </div>
          <List maxHeight={allLessonsFor === entityId ? 320 : 160}>
            {(allLessonsFor === entityId ? matches : matches.slice(0, 5)).map(m => {
              const sec = tocById.get(m.sectionId)
              const label = sec ? (sec.kind === 'preface' ? sec.title : `§${sec.number} ${sec.title}`) : m.sectionId
              return (
                <ListItem
                  key={m.sectionId}
                  title={label}
                  hint="Open this lesson in the OpenStax reader"
                  trailing={`${m.mentionCount}×`}
                  onClick={() => openPanel('openstax', m.sectionId)}
                />
              )
            })}
          </List>
          {matches.length > 5 && (
            <button
              type="button"
              onClick={() => setAllLessonsFor(allLessonsFor === entityId ? null : entityId)}
              style={{ background: 'none', border: 'none', padding: '6px 0 0', cursor: 'pointer', color: 'var(--text-interactive)', fontSize: '12px' }}
            >
              {allLessonsFor === entityId ? 'Show fewer' : `Show all ${matches.length} lessons`}
            </button>
          )}
        </div>
      )}
      <Note>
        Source:{' '}
        <a
          href={bookUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={externalLinkStyle}
          onMouseEnter={(e) => { e.currentTarget.style.textDecoration = 'underline' }}
          onMouseLeave={(e) => { e.currentTarget.style.textDecoration = 'none' }}
        >
          OpenStax A&amp;P 2e
        </a>
        {' · '}
        <a
          href={licenceUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={externalLinkStyle}
          onMouseEnter={(e) => { e.currentTarget.style.textDecoration = 'underline' }}
          onMouseLeave={(e) => { e.currentTarget.style.textDecoration = 'none' }}
        >
          {licenceLabel}
        </a>
        . {linksMeta?.passB ? `Matched: Pass A + ${linksMeta.passB.model} (${linksMeta.passB.runDate}).` : 'Matched automatically.'}
      </Note>
    </div>
  )
}
