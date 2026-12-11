/**
 * OpenStax extension bundle — CC-BY-NC-SA-4.0
 * Adapts openstax/osbooks-anatomy-physiology (public/data/text/openstax/).
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, ChevronLeft, ChevronRight, ExternalLink, ListTree, Search, X } from 'lucide-react'
import { FlagButton } from '@core/ui'
import { Note } from '@core/ui'
import { useLayoutStore } from '@core/store'
import { useStore, useEntityRegistry } from '@core/store'
import {
  buildPathMentionsMap,
  getStructureKeyForEntity,
  hoverStructureByKey,
  resolvePrimaryEntityForKey,
  selectStructureByKey,
  structureLinkColor
} from './openstaxLinks'
import { buildTocLookup, searchOpenStaxCatalog } from './openstaxSearch'
import { OpenStaxSearchResults } from './OpenStaxSearchResults'
import { useOpenStaxStore } from './openstaxStore'
import type { OpenStaxBlock, OpenStaxMention, OpenStaxSection } from './types'

const DEFAULT_BOOK_URL = 'https://openstax.org/details/books/anatomy-and-physiology-2e'
const DEFAULT_REPO = 'openstax/osbooks-anatomy-physiology'
const DEFAULT_REPO_URL = 'https://github.com/openstax/osbooks-anatomy-physiology'
const DEFAULT_LICENCE = 'CC BY-NC-SA 4.0'
const DEFAULT_LICENCE_URL = 'https://creativecommons.org/licenses/by-nc-sa/4.0/'

const linkStyle: React.CSSProperties = {
  color: 'var(--text-interactive)',
  textDecoration: 'none'
}

const navBtnStyle: React.CSSProperties = {
  background: 'transparent',
  border: '1px solid var(--ui-border)',
  borderRadius: '4px',
  color: 'var(--text-primary)',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  padding: '3px 7px',
  fontSize: '11px'
}

function getBlockId(block: OpenStaxBlock): string | undefined {
  if ('id' in block && typeof block.id === 'string') return block.id
  return undefined
}

function blockMatchesQuery(block: OpenStaxBlock, lowerQuery: string): boolean {
  switch (block.type) {
    case 'heading':
    case 'paragraph':
    case 'equation':
      return block.text.toLowerCase().includes(lowerQuery)
    case 'figure':
      return [block.label, block.title, block.caption].some(
        v => typeof v === 'string' && v.toLowerCase().includes(lowerQuery)
      )
    case 'list':
      return (
        (block.title?.toLowerCase().includes(lowerQuery) ?? false) ||
        block.items.some(item => item.toLowerCase().includes(lowerQuery))
      )
    case 'table':
      return (
        (block.label?.toLowerCase().includes(lowerQuery) ?? false) ||
        (block.caption?.toLowerCase().includes(lowerQuery) ?? false) ||
        block.rows.some(row => row.some(cell => cell.toLowerCase().includes(lowerQuery)))
      )
    case 'note':
      return (
        (block.title?.toLowerCase().includes(lowerQuery) ?? false) ||
        block.blocks.some(inner => blockMatchesQuery(inner, lowerQuery))
      )
    case 'exercise':
      return (
        block.problem.some(inner => blockMatchesQuery(inner, lowerQuery)) ||
        (block.solution?.some(inner => blockMatchesQuery(inner, lowerQuery)) ?? false)
      )
  }
}

interface ReaderLinkContextValue {
  pathMentions: Map<string, OpenStaxMention[]> | null
  selectedStructureKey?: string
  onSearchSubstance?: (substanceKey: string) => void
}

const ReaderLinkContext = createContext<ReaderLinkContextValue>({ pathMentions: null })

const LinkedText: React.FC<{ text: string; path: string }> = ({ text, path }) => {
  const { pathMentions, selectedStructureKey, onSearchSubstance } = useContext(ReaderLinkContext)
  // Re-render when meshes load/unload so link colours stay true
  useEntityRegistry(s => s.revision)
  useEntityRegistry(s => s.inactiveRevision)
  const mentions = pathMentions?.get(path)
  if (!mentions || mentions.length === 0) return <>{text}</>

  const parts: React.ReactNode[] = []
  let cursor = 0

  for (const mention of mentions) {
    const key = mention.key
    const substance = mention.substance
    const hasMesh = Boolean(key && resolvePrimaryEntityForKey(key))
    const isStructureLink = Boolean(key)
    const isSubstanceLink = !isStructureLink && Boolean(substance)
    if (!isStructureLink && !isSubstanceLink) continue
    const { start, end } = mention.position
    if (start < cursor || end > text.length) continue
    if (text.slice(start, end) !== mention.surface) continue

    if (start > cursor) {
      parts.push(text.slice(cursor, start))
    }

    if (isStructureLink && key) {
      const isSelected = Boolean(selectedStructureKey && selectedStructureKey === key)
      parts.push(
        <span
          key={`${start}-${end}`}
          role="button"
          tabIndex={0}
          title={`${mention.term} — ${hasMesh ? 'click to select in 3D' : 'click to inspect in FIPAT'}`}
          onMouseEnter={() => hoverStructureByKey(key)}
          onMouseLeave={() => hoverStructureByKey(null)}
          onFocus={() => hoverStructureByKey(key)}
          onBlur={() => hoverStructureByKey(null)}
          onClick={(e) => {
            e.stopPropagation()
            hoverStructureByKey(null)
            selectStructureByKey(key)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              e.stopPropagation()
              hoverStructureByKey(null)
              selectStructureByKey(key)
            }
          }}
          style={{
            color: structureLinkColor(key),
            cursor: 'pointer',
            textDecoration: 'underline',
            textDecorationStyle: isSelected ? 'solid' : 'dotted',
            textUnderlineOffset: '2px',
            borderRadius: '2px',
            backgroundColor: isSelected
              ? 'color-mix(in srgb, var(--accent-selection) 16%, transparent)'
              : undefined
          }}
        >
          {mention.surface}
        </span>
      )
    } else if (substance) {
      parts.push(
        <span
          key={`${start}-${end}`}
          role="button"
          tabIndex={0}
          title={`Substance: ${mention.term} (${substance}) — click to find sections`}
          onClick={(e) => {
            e.stopPropagation()
            onSearchSubstance?.(substance)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              e.stopPropagation()
              onSearchSubstance?.(substance)
            }
          }}
          style={{
            color: 'var(--text-primary)',
            cursor: 'pointer',
            textDecoration: 'underline',
            textDecorationStyle: 'dashed',
            textDecorationColor: 'var(--text-secondary)',
            textUnderlineOffset: '2px',
            borderRadius: '2px'
          }}
        >
          {mention.surface}
        </span>
      )
    }
    cursor = end
  }

  if (parts.length === 0) return <>{text}</>
  if (cursor < text.length) parts.push(text.slice(cursor))
  return <>{parts}</>
}

const BlockListRenderer: React.FC<{
  blocks: OpenStaxBlock[]
  highlightedIndex?: number | null
  keyPrefix: string
  pathPrefix: string
}> = ({ blocks, highlightedIndex = null, keyPrefix, pathPrefix }) => (
  <>
    {blocks.map((block, index) => {
      const isHighlighted = highlightedIndex === index
      const blockId = getBlockId(block)
      const blockPath = `${pathPrefix}[${index}]`
      return (
        <div
          key={`${keyPrefix}-${index}`}
          data-openstax-block={pathPrefix === 'blocks' ? String(index) : undefined}
          data-openstax-id={blockId}
          style={isHighlighted ? {
            borderLeft: '2px solid var(--accent-selection)',
            backgroundColor: 'color-mix(in srgb, var(--accent-selection) 10%, transparent)',
            paddingLeft: '8px',
            borderRadius: '2px'
          } : undefined}
        >
          <OpenStaxBlockView block={block} keyPrefix={`${keyPrefix}-${index}`} path={blockPath} />
        </div>
      )
    })}
  </>
)

const OpenStaxBlockView: React.FC<{ block: OpenStaxBlock; keyPrefix: string; path: string }> = ({ block, keyPrefix, path }) => {
  switch (block.type) {
    case 'heading': {
      const size = block.level <= 1 ? '14.5px' : block.level === 2 ? '13.5px' : '12.5px'
      return (
        <div
          style={{
            marginTop: block.level <= 1 ? '14px' : '10px',
            marginBottom: '2px',
            fontSize: size,
            fontWeight: 600,
            color: 'var(--text-strong)',
            lineHeight: 1.35
          }}
        >
          <LinkedText text={block.text} path={`${path}.text`} />
        </div>
      )
    }

    case 'paragraph':
      return (
        <p style={{ margin: 0, fontSize: '12.5px', lineHeight: 1.6, color: 'var(--text-primary)' }}>
          <LinkedText text={block.text} path={`${path}.text`} />
        </p>
      )

    case 'list': {
      const ListTag = block.listType === 'enumerated' ? 'ol' : 'ul'
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {block.title && (
            <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-strong)' }}>
              <LinkedText text={block.title} path={`${path}.title`} />
            </div>
          )}
          <ListTag style={{ margin: 0, paddingLeft: '18px', fontSize: '12.5px', lineHeight: 1.55, color: 'var(--text-primary)' }}>
            {block.items.map((item, i) => (
              <li key={i} style={{ marginBottom: '3px' }}>
                <LinkedText text={item} path={`${path}.items[${i}]`} />
              </li>
            ))}
          </ListTag>
        </div>
      )
    }

    case 'note': {
      const tag = block.noteClass?.replace(/-/g, ' ').trim()
      return (
        <div
          style={{
            padding: '8px 10px',
            backgroundColor: 'var(--bg-secondary)',
            border: '1px solid var(--ui-border)',
            borderLeft: '2px solid var(--accent-active)',
            borderRadius: '4px',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px'
          }}
        >
          {(block.title || tag) && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-strong)' }}>
                {block.title ? <LinkedText text={block.title} path={`${path}.title`} /> : tag}
              </span>
              {block.title && tag && (
                <span style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.4px', color: 'var(--text-secondary)' }}>
                  {tag}
                </span>
              )}
            </div>
          )}
          <BlockListRenderer blocks={block.blocks} keyPrefix={`${keyPrefix}-note`} pathPrefix={`${path}.blocks`} />
        </div>
      )
    }

    case 'figure':
      return (
        <div
          style={{
            padding: '8px 10px',
            backgroundColor: 'var(--bg-secondary)',
            border: '1px solid var(--ui-border)',
            borderRadius: '4px',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px'
          }}
        >
          <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-strong)' }}>
            {[block.label, block.title].filter(Boolean).join(' · ') || 'Figure'}
          </div>
          {block.caption && (
            <div style={{ fontSize: '12px', lineHeight: 1.5, color: 'var(--text-secondary)' }}>
              <LinkedText text={block.caption} path={`${path}.caption`} />
            </div>
          )}
        </div>
      )

    case 'table': {
      const maxCols = Math.max(1, ...block.rows.map(r => r.length))
      const headerCount = block.headerRowCount ?? 0
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {(block.label || block.caption) && (
            <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-strong)' }}>
              {block.label}
              {block.label && block.caption ? ' · ' : null}
              {block.caption ? <LinkedText text={block.caption} path={`${path}.caption`} /> : null}
            </div>
          )}
          <div style={{ overflowX: 'auto', border: '1px solid var(--ui-border)', borderRadius: '4px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11.5px' }}>
              <tbody>
                {block.rows.map((row, rIdx) => {
                  const isHeader = rIdx < headerCount || (rIdx === 0 && row.length === 1 && maxCols > 1)
                  return (
                    <tr
                      key={rIdx}
                      style={{
                        backgroundColor: isHeader ? 'var(--bg-header)' : undefined,
                        borderTop: rIdx > 0 ? '1px solid var(--ui-border)' : undefined
                      }}
                    >
                      {row.map((cell, cIdx) => {
                        const CellTag = isHeader ? 'th' : 'td'
                        const colSpan = row.length === 1 && maxCols > 1 ? maxCols : undefined
                        return (
                          <CellTag
                            key={cIdx}
                            colSpan={colSpan}
                            style={{
                              padding: '5px 7px',
                              textAlign: 'left',
                              verticalAlign: 'top',
                              fontWeight: isHeader ? 600 : 400,
                              color: isHeader ? 'var(--text-strong)' : 'var(--text-primary)',
                              borderLeft: cIdx > 0 ? '1px solid var(--ui-border)' : undefined
                            }}
                          >
                            <LinkedText text={cell} path={`${path}.rows[${rIdx}][${cIdx}]`} />
                          </CellTag>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )
    }

    case 'equation':
      return (
        <div
          style={{
            padding: '7px 10px',
            backgroundColor: 'var(--bg-secondary)',
            border: '1px solid var(--ui-border)',
            borderRadius: '4px',
            textAlign: 'center',
            fontFamily: 'var(--font-ui)',
            fontSize: '12px',
            color: 'var(--text-strong)'
          }}
        >
          <LinkedText text={block.text} path={`${path}.text`} />
        </div>
      )

    case 'exercise':
      return (
        <div
          style={{
            padding: '8px 10px',
            backgroundColor: 'var(--bg-secondary)',
            border: '1px solid var(--ui-border)',
            borderRadius: '4px',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px'
          }}
        >
          <BlockListRenderer blocks={block.problem} keyPrefix={`${keyPrefix}-prob`} pathPrefix={`${path}.problem`} />
          {block.solution && block.solution.length > 0 && (
            <details style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
              <summary style={{ cursor: 'pointer', color: 'var(--text-interactive)', userSelect: 'none' }}>
                Show solution
              </summary>
              <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <BlockListRenderer blocks={block.solution} keyPrefix={`${keyPrefix}-sol`} pathPrefix={`${path}.solution`} />
              </div>
            </details>
          )}
        </div>
      )
  }
}

function resolveJumpBlockIndex(section: OpenStaxSection, anchor?: string, query?: string): number | null {
  if (anchor) {
    const blockMatch = anchor.match(/^block-(\d+)$/)
    if (blockMatch) {
      const idx = Number(blockMatch[1])
      if (idx >= 0 && idx < section.blocks.length) return idx
    }
    const byId = section.blocks.findIndex(b => getBlockId(b) === anchor)
    if (byId >= 0) return byId
  }
  if (query) {
    const lower = query.toLowerCase()
    const byText = section.blocks.findIndex(b => blockMatchesQuery(b, lower))
    if (byText >= 0) return byText
  }
  return null
}

export const OpenStaxPanel: React.FC = () => {
  const panelRefEntry = useLayoutStore(s => s.panelRefs['openstax'])
  const openDestination = useLayoutStore(s => s.openDestination)
  const selectedNodeId = useStore(s => s.selectedNodeId)

  const toc = useOpenStaxStore(s => s.toc)
  const linksStatus = useOpenStaxStore(s => s.linksStatus)
  const linksMeta = useOpenStaxStore(s => s.linksMeta)
  const matchesByKey = useOpenStaxStore(s => s.matchesByKey)
  const matchesBySubstance = useOpenStaxStore(s => s.matchesBySubstance)
  const matchesByTopic = useOpenStaxStore(s => s.matchesByTopic)
  const indexStatus = useOpenStaxStore(s => s.indexStatus)
  const indexError = useOpenStaxStore(s => s.indexError)
  const normalizedIndex = useOpenStaxStore(s => s.normalizedIndex)
  const activeSectionId = useOpenStaxStore(s => s.activeSectionId)
  const sectionsById = useOpenStaxStore(s => s.sectionsById)
  const sectionMentionsById = useOpenStaxStore(s => s.sectionMentionsById)
  const loadingSectionIds = useOpenStaxStore(s => s.loadingSectionIds)
  const sectionErrors = useOpenStaxStore(s => s.sectionErrors)
  const pendingJump = useOpenStaxStore(s => s.pendingJump)
  const loadToc = useOpenStaxStore(s => s.loadToc)
  const loadIndex = useOpenStaxStore(s => s.loadIndex)
  const loadLinks = useOpenStaxStore(s => s.loadLinks)
  const openSection = useOpenStaxStore(s => s.openSection)
  const openRef = useOpenStaxStore(s => s.openRef)

  const [searchQuery, setSearchQuery] = useState('')
  const [showSearchResults, setShowSearchResults] = useState(false)

  const bodyRef = useRef<HTMLDivElement>(null)
  const handledNonceRef = useRef<number>(-1)

  useEffect(() => {
    void loadToc()
  }, [loadToc])

  useEffect(() => () => hoverStructureByKey(null), [])

  useEffect(() => {
    if (!panelRefEntry) return
    if (handledNonceRef.current === panelRefEntry.nonce) return
    handledNonceRef.current = panelRefEntry.nonce
    setShowSearchResults(false)
    void openRef(panelRefEntry.ref)
  }, [panelRefEntry, openRef])

  const activeSection = activeSectionId ? sectionsById[activeSectionId] : undefined
  const isLoadingSection = Boolean(activeSectionId && loadingSectionIds[activeSectionId])
  const sectionError = activeSectionId ? sectionErrors[activeSectionId] : undefined

  const tocLookup = useMemo(() => buildTocLookup(toc), [toc])
  const orderedSections = useMemo(() => tocLookup.entries.map(e => e.section), [tocLookup])
  const currentIndex = useMemo(
    () => (activeSectionId ? orderedSections.findIndex(s => s.id === activeSectionId) : -1),
    [orderedSections, activeSectionId]
  )
  const prevSection = currentIndex > 0 ? orderedSections[currentIndex - 1] : null
  const nextSection = currentIndex >= 0 && currentIndex + 1 < orderedSections.length
    ? orderedSections[currentIndex + 1]
    : null

  const ensureSearchIndexes = useCallback(() => {
    void loadToc()
    void loadIndex()
    void loadLinks()
  }, [loadToc, loadIndex, loadLinks])

  const handleSearchSubstance = useCallback((substanceKey: string) => {
    ensureSearchIndexes()
    setSearchQuery(substanceKey.replace(/-/g, ' '))
    setShowSearchResults(true)
  }, [ensureSearchIndexes])

  const isSearchActive = showSearchResults && searchQuery.trim().length > 0
  const searchResults = useMemo(
    () => (isSearchActive
      ? searchOpenStaxCatalog({
          query: searchQuery,
          tocLookup,
          normalizedIndex,
          matchesByKey,
          matchesBySubstance,
          matchesByTopic
        })
      : { sections: [], terms: [], targets: [] }),
    [isSearchActive, searchQuery, tocLookup, normalizedIndex, matchesByKey, matchesBySubstance, matchesByTopic]
  )

  const highlightedBlockIndex = useMemo(() => {
    if (!pendingJump || !activeSection || activeSection.id !== pendingJump.sectionId) return null
    if (pendingJump.anchor === 'glossary') return null
    return resolveJumpBlockIndex(activeSection, pendingJump.anchor, pendingJump.query)
  }, [pendingJump, activeSection])

  const highlightedGlossary = Boolean(
    pendingJump && activeSection && activeSection.id === pendingJump.sectionId && pendingJump.anchor === 'glossary'
  )

  const pathMentions = useMemo(() => {
    if (!activeSectionId) return null
    const mentions = sectionMentionsById[activeSectionId]
    return mentions && mentions.length > 0 ? buildPathMentionsMap(mentions) : null
  }, [activeSectionId, sectionMentionsById])

  const selectedStructureKey = useMemo(
    () => getStructureKeyForEntity(selectedNodeId),
    [selectedNodeId]
  )

  const linkContextValue = useMemo<ReaderLinkContextValue>(
    () => ({ pathMentions, selectedStructureKey, onSearchSubstance: handleSearchSubstance }),
    [pathMentions, selectedStructureKey, handleSearchSubstance]
  )

  // Apply section open scroll / anchor whenever activeSection renders for a pending jump
  const appliedJumpNonceRef = useRef<number>(-1)
  useEffect(() => {
    if (!pendingJump || !activeSection || activeSection.id !== pendingJump.sectionId) return
    if (appliedJumpNonceRef.current === pendingJump.nonce) return
    appliedJumpNonceRef.current = pendingJump.nonce

    const container = bodyRef.current
    if (!container) return

    if (pendingJump.anchor === 'glossary') {
      container.querySelector('[data-openstax-glossary]')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }

    if (highlightedBlockIndex !== null) {
      const el = container.querySelector(`[data-openstax-block="${highlightedBlockIndex}"]`)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        return
      }
    }

    container.scrollTo({ top: 0 })
  }, [pendingJump, activeSection, highlightedBlockIndex])

  // Attribution metadata resolved cleanly from section -> toc -> verified defaults
  const bookUrl = activeSection?.source.bookUrl ?? toc?.bookUrl ?? DEFAULT_BOOK_URL
  const repoSlug = activeSection?.source.repo ?? toc?.repo ?? DEFAULT_REPO
  const repoUrl = activeSection?.source.repoUrl ?? toc?.repoUrl ?? DEFAULT_REPO_URL
  const commit = activeSection?.source.commit ?? toc?.commit
  const licenceLabel = activeSection?.licence?.replace(/-/g, ' ') ?? toc?.licence?.replace(/-/g, ' ') ?? DEFAULT_LICENCE
  const licenceUrl = activeSection?.licenceUrl ?? toc?.licenceUrl ?? DEFAULT_LICENCE_URL

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minWidth: 0, fontFamily: 'var(--font-ui)' }}>
      {/* Panel header */}
      <div
        style={{
          padding: '6px 8px',
          backgroundColor: 'var(--bg-header)',
          borderBottom: '1px solid var(--ui-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexShrink: 0
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
          <BookOpen size={13} color="var(--text-secondary)" style={{ flexShrink: 0 }} />
          <h3 style={{ margin: 0, fontSize: 'var(--text-xs)', fontWeight: 'var(--font-weight-medium)', textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--text-secondary)' }}>
            OpenStax
          </h3>
          {activeSection && (
            <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-primary)', fontWeight: 'var(--font-weight-medium)' }}>
              §{activeSection.number}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
          {activeSection && (
            <>
              <button
                type="button"
                style={{ ...navBtnStyle, padding: '2px 5px', opacity: prevSection ? 1 : 0.35, cursor: prevSection ? 'pointer' : 'default' }}
                disabled={!prevSection}
                onClick={() => prevSection && void openSection(prevSection.id)}
                title={prevSection ? `Previous: ${prevSection.number} ${prevSection.title}` : 'No previous section'}
              >
                <ChevronLeft size={13} />
              </button>
              <button
                type="button"
                style={{ ...navBtnStyle, padding: '2px 5px', opacity: nextSection ? 1 : 0.35, cursor: nextSection ? 'pointer' : 'default' }}
                disabled={!nextSection}
                onClick={() => nextSection && void openSection(nextSection.id)}
                title={nextSection ? `Next: ${nextSection.number} ${nextSection.title}` : 'No next section'}
              >
                <ChevronRight size={13} />
              </button>
            </>
          )}
          <button
            type="button"
            style={navBtnStyle}
            onClick={() => openDestination('explorer')}
            title="Show Explorer table of contents"
          >
            <ListTree size={12} />
            <span>TOC</span>
          </button>
        </div>
      </div>

      {/* Search bar */}
      <div
        style={{
          padding: '6px 8px',
          borderBottom: '1px solid var(--ui-border)',
          backgroundColor: 'var(--bg-shell)',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          flexShrink: 0
        }}
      >
        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            backgroundColor: 'var(--bg-input)',
            border: isSearchActive ? '1px solid var(--accent-active)' : '1px solid var(--ui-border-input)',
            borderRadius: '4px',
            padding: '3px 7px'
          }}
        >
          <Search size={12} color="var(--text-secondary)" style={{ flexShrink: 0 }} />
          <input
            type="text"
            value={searchQuery}
            aria-label="Search OpenStax sections, index terms, and keys"
            placeholder="Search sections, terms, keys…"
            onFocus={() => {
              ensureSearchIndexes()
              if (searchQuery.trim()) setShowSearchResults(true)
            }}
            onChange={(e) => {
              ensureSearchIndexes()
              setSearchQuery(e.target.value)
              setShowSearchResults(true)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setSearchQuery('')
                setShowSearchResults(false)
              }
            }}
            style={{
              flex: 1,
              minWidth: 0,
              background: 'none',
              border: 'none',
              outline: 'none',
              color: 'var(--text-primary)',
              fontSize: '11.5px',
              padding: 0
            }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('')
                setShowSearchResults(false)
              }}
              title="Clear search"
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                color: 'var(--text-secondary)',
                display: 'inline-flex',
                alignItems: 'center'
              }}
            >
              <X size={12} />
            </button>
          )}
        </div>
        {searchQuery.trim() && activeSection && (
          <button
            type="button"
            style={{ ...navBtnStyle, padding: '2px 7px', flexShrink: 0 }}
            onClick={() => setShowSearchResults(v => !v)}
            title={isSearchActive ? 'Return to open section' : 'Show search results'}
          >
            {isSearchActive ? 'Reader' : 'Results'}
          </button>
        )}
      </div>

      {/* Reader body */}
      <div
        ref={bodyRef}
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          padding: '12px 14px 18px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px'
        }}
      >
        {isSearchActive ? (
          <OpenStaxSearchResults
            query={searchQuery}
            results={searchResults}
            tocById={tocLookup.byId}
            indexStatus={indexStatus}
            indexError={indexError}
            linksStatus={linksStatus}
            onOpenSection={(sectionId, query) => {
              setShowSearchResults(false)
              void openSection(sectionId, query ? { query } : undefined)
            }}
            onOpenRef={(rawRef) => {
              setShowSearchResults(false)
              void openRef(rawRef)
            }}
          />
        ) : !activeSectionId ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-strong)' }}>
              Anatomy and Physiology 2e
            </div>
            <Note>
              Open the <strong>Explorer</strong> tree picker on the left and choose <strong>OpenStax A&amp;P 2e</strong> to browse chapters and sections. Each section loads on demand.
            </Note>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px' }}>
              <button type="button" style={navBtnStyle} onClick={() => openDestination('explorer')}>
                <ListTree size={12} />
                <span>Open Explorer</span>
              </button>
              <button type="button" style={navBtnStyle} onClick={() => void openSection('m46844')}>
                Read Preface
              </button>
              <button type="button" style={navBtnStyle} onClick={() => void openSection('m45983')}>
                Start §1.1
              </button>
            </div>
          </div>
        ) : isLoadingSection && !activeSection ? (
          <Note>Loading section…</Note>
        ) : sectionError && !activeSection ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontSize: '12px', color: 'var(--text-danger)' }}>
              Could not load section ({sectionError}).
            </div>
            <button
              type="button"
              style={{ ...navBtnStyle, alignSelf: 'flex-start' }}
              onClick={() => void openSection(activeSectionId)}
            >
              Retry
            </button>
          </div>
        ) : activeSection ? (
          <ReaderLinkContext.Provider value={linkContextValue}>
            {(activeSection.unit || activeSection.chapter) && (
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                {[
                  activeSection.unit && `Unit ${activeSection.unit.number}: ${activeSection.unit.title}`,
                  activeSection.chapter && `Ch. ${activeSection.chapter.number}: ${activeSection.chapter.title}`
                ].filter(Boolean).join(' › ')}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', paddingBottom: '6px', borderBottom: '1px solid var(--ui-border)' }}>
              <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: 'var(--text-strong)', lineHeight: 1.3 }}>
                {activeSection.kind === 'preface' ? '' : `${activeSection.number} `}
                <LinkedText text={activeSection.title} path="title" />
              </h2>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', fontSize: '11px', color: 'var(--text-secondary)' }}>
                <a href={activeSection.source.bookUrl} target="_blank" rel="noopener noreferrer" style={{ ...linkStyle, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                  <span>OpenStax book</span>
                  <ExternalLink size={10} />
                </a>
                <a
                  href={`${activeSection.source.repoUrl}/blob/${activeSection.source.commit}/${activeSection.source.file}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ ...linkStyle, display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                >
                  <span>{activeSection.source.file}</span>
                  <ExternalLink size={10} />
                </a>
                <FlagButton
                  targetType="source_comparison"
                  targetId={`openstax:${activeSection.id}`}
                  targetLabel={`OpenStax §${activeSection.number} ${activeSection.title}`}
                  fieldPath="openstax.section"
                  sourceId="openstax"
                  sourceTitle={`OpenStax §${activeSection.number} ${activeSection.title}`}
                  sourceUrl={activeSection.source.bookUrl}
                  currentValue={linksMeta?.passB ? `Pass A + ${linksMeta.passB.model}` : 'Pass A'}
                  buttonStyle="link"
                />
              </div>
            </div>

            {activeSection.objectives.length > 0 && (
              <div
                style={{
                  padding: '8px 10px',
                  backgroundColor: 'var(--bg-secondary)',
                  border: '1px solid var(--ui-border)',
                  borderRadius: '4px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px'
                }}
              >
                <div style={{ fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-secondary)' }}>
                  Learning Objectives
                </div>
                <BlockListRenderer blocks={activeSection.objectives} keyPrefix="obj" pathPrefix="objectives" />
              </div>
            )}

            <BlockListRenderer
              blocks={activeSection.blocks}
              highlightedIndex={highlightedBlockIndex}
              keyPrefix="main"
              pathPrefix="blocks"
            />

            {activeSection.glossary.length > 0 && (
              <div
                data-openstax-glossary
                style={{
                  marginTop: '10px',
                  paddingTop: '10px',
                  borderTop: '1px solid var(--ui-border)',
                  borderLeft: highlightedGlossary ? '2px solid var(--accent-selection)' : undefined,
                  backgroundColor: highlightedGlossary
                    ? 'color-mix(in srgb, var(--accent-selection) 10%, transparent)'
                    : undefined,
                  paddingLeft: highlightedGlossary ? '8px' : undefined,
                  borderRadius: highlightedGlossary ? '2px' : undefined,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px'
                }}
              >
                <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-strong)' }}>
                  Key Terms
                </div>
                {activeSection.glossary.map((entry, i) => (
                  <div key={i} style={{ fontSize: '12px', lineHeight: 1.5, color: 'var(--text-primary)' }}>
                    <strong style={{ color: 'var(--text-strong)' }}>
                      <LinkedText text={entry.term} path={`glossary[${i}].term`} />:
                    </strong>{' '}
                    <span style={{ color: 'var(--text-secondary)' }}>
                      <LinkedText text={entry.meaning} path={`glossary[${i}].meaning`} />
                    </span>
                  </div>
                ))}
              </div>
            )}

            {(prevSection || nextSection) && (
              <div
                style={{
                  marginTop: '12px',
                  paddingTop: '10px',
                  borderTop: '1px solid var(--ui-border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: '8px'
                }}
              >
                {prevSection ? (
                  <button
                    type="button"
                    style={{ ...navBtnStyle, maxWidth: '48%', overflow: 'hidden' }}
                    onClick={() => void openSection(prevSection.id)}
                    title={`${prevSection.number} ${prevSection.title}`}
                  >
                    <ChevronLeft size={12} style={{ flexShrink: 0 }} />
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {prevSection.kind === 'preface' ? prevSection.title : `${prevSection.number} ${prevSection.title}`}
                    </span>
                  </button>
                ) : <span />}
                {nextSection && (
                  <button
                    type="button"
                    style={{ ...navBtnStyle, maxWidth: '48%', overflow: 'hidden', marginLeft: 'auto' }}
                    onClick={() => void openSection(nextSection.id)}
                    title={`${nextSection.number} ${nextSection.title}`}
                  >
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {nextSection.number} {nextSection.title}
                    </span>
                    <ChevronRight size={12} style={{ flexShrink: 0 }} />
                  </button>
                )}
              </div>
            )}
          </ReaderLinkContext.Provider>
        ) : null}
      </div>

      {/* Persistent attribution line required on every reader view (CC BY-NC-SA 4.0) */}
      <div
        style={{
          padding: '6px 10px',
          backgroundColor: 'var(--bg-header)',
          borderTop: '1px solid var(--ui-border)',
          fontSize: '10.5px',
          lineHeight: 1.4,
          color: 'var(--text-secondary)',
          flexShrink: 0
        }}
      >
        Access for free at{' '}
        <a href={bookUrl} target="_blank" rel="noopener noreferrer" style={linkStyle}>
          openstax.org
        </a>
        {' '}— OpenStax Anatomy and Physiology 2e (Rice University),{' '}
        <a href={licenceUrl} target="_blank" rel="noopener noreferrer" style={linkStyle}>
          {licenceLabel}
        </a>
        . Source:{' '}
        <a href={repoUrl} target="_blank" rel="noopener noreferrer" style={linkStyle}>
          {repoSlug}
        </a>
        {commit ? ` (${commit.slice(0, 12)})` : ''}.
        {linksMeta?.passB ? ` Matched: Pass A + ${linksMeta.passB.model} (${linksMeta.passB.runDate}).` : ''}
      </div>
    </div>
  )
}
