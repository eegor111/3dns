import { useEffect, useState, useRef } from 'react'
import {
  BookOpen,
  ExternalLink,
  Crosshair,
  CheckCircle2,
  AlertTriangle,
  GitBranch,
  Layers,
  Flag,
  GitCompare,
  Copy,
  Check,
  Download,
  Filter
} from 'lucide-react'
import { useTextbookStore, type TextbookPassage, type TextbookReflexArc } from './textbookStore'
import { useStore } from '../../store/useStore'
import { useFlagRegistry } from '../../store/flagRegistry'
import { hierarchyData } from '../../store/entityRegistry'
import { findNodeAndPath } from '../../utils/treeUtils'
import { FlagButton } from '../../components/FlagDialog'
import { TextbookComparisonView } from './TextbookComparisonView'
import type { ReviewFlag } from '../../types/flag'

export const TextbookReaderCanvas = () => {
  const load = useTextbookStore(s => s.load)
  const status = useTextbookStore(s => s.status)
  const book = useTextbookStore(s => s.book)
  const bundle = useTextbookStore(s => s.bundle)
  const activeChapterNumber = useTextbookStore(s => s.activeChapterNumber)
  const activeSectionNumber = useTextbookStore(s => s.activeSectionNumber)
  const setActiveChapter = useTextbookStore(s => s.setActiveChapter)
  const setActiveSection = useTextbookStore(s => s.setActiveSection)
  const activePassageId = useTextbookStore(s => s.activePassageId)
  const selectPassage = useTextbookStore(s => s.selectPassage)
  const activeReflexArcId = useTextbookStore(s => s.activeReflexArcId)
  const selectReflexArc = useTextbookStore(s => s.selectReflexArc)

  const [activeTab, setActiveTab] = useState<'text' | 'reflexes' | 'compare' | 'review'>('text')
  const [reviewFilter, setReviewFilter] = useState<'all' | 'open' | 'community' | 'machine'>('all')
  const [copiedExport, setCopiedExport] = useState(false)
  const passageRefs = useRef<Record<string, HTMLElement | null>>({})

  const setSelectedNodeId = useStore(s => s.setSelectedNodeId)
  const setTargetBounds = useStore(s => s.setTargetBounds)
  const markedEntityIds = useStore(s => s.markedEntityIds)

  const flags = useFlagRegistry(s => s.flags)
  const resolveFlag = useFlagRegistry(s => s.resolveFlag)
  const reopenFlag = useFlagRegistry(s => s.reopenFlag)
  const removeFlag = useFlagRegistry(s => s.removeFlag)
  const exportPayload = useFlagRegistry(s => s.exportContributionPayload)
  const openFlagsCount = useFlagRegistry(s => s.getOpenFlagsCount())

  useEffect(() => {
    load()
  }, [load])

  // Scroll to active passage when changed
  useEffect(() => {
    if (activePassageId && passageRefs.current[activePassageId]) {
      passageRefs.current[activePassageId]?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest'
      })
    }
  }, [activePassageId])

  if (status === 'loading' || status === 'idle') {
    return (
      <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '13px' }}>
        Loading OpenStax Anatomy &amp; Physiology 2e…
      </div>
    )
  }

  if (status === 'error' || !book) {
    return (
      <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '13px' }}>
        Could not load textbook content.
      </div>
    )
  }

  // Resolve active chapter and section metadata
  let currentChapter = book.units.flatMap(u => u.chapters).find(c => c.number === activeChapterNumber)
  if (!currentChapter) {
    currentChapter = book.units[0]?.chapters[0]
  }

  let currentSection = currentChapter?.sections.find(s => s.number === activeSectionNumber)
  if (!currentSection && currentChapter?.sections[0]) {
    currentSection = currentChapter.sections[0]
  }

  const isLinked = Boolean(bundle && bundle.section === activeSectionNumber)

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

  const handleCopyContribution = () => {
    const { markdown } = exportPayload()
    navigator.clipboard.writeText(markdown)
    setCopiedExport(true)
    setTimeout(() => setCopiedExport(false), 2000)
  }

  const handleDownloadJson = () => {
    const { json } = exportPayload()
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `3dns_flags_export_${Date.now()}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const filteredFlags = flags.filter(f => {
    if (reviewFilter === 'open') return f.status === 'open'
    if (reviewFilter === 'community') return f.flagType === 'community_flag'
    if (reviewFilter === 'machine') return f.flagType === 'machine_discrepancy'
    return true
  })

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: 'var(--bg-primary)',
        color: 'var(--text-primary)',
        overflow: 'hidden'
      }}
    >
      {/* Chapter & Section Header Bar with Whole-Book Navigator */}
      <div
        style={{
          padding: '10px 16px',
          borderBottom: '1px solid var(--ui-border)',
          backgroundColor: 'var(--bg-elevated)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          flexShrink: 0
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {/* Chapter Selector Dropdown (All 28 Chapters) */}
          <select
            value={currentChapter?.number || 20}
            onChange={(e) => setActiveChapter(Number(e.target.value))}
            style={{
              background: 'var(--bg-input)',
              color: 'var(--text-primary)',
              border: '1px solid var(--ui-border-input)',
              borderRadius: '4px',
              padding: '4px 8px',
              fontSize: '11.5px',
              cursor: 'pointer',
              maxWidth: '260px'
            }}
            title="Select Chapter (1 to 28)"
          >
            {book.units.map(u => (
              <optgroup key={u.number} label={`Unit ${u.number}: ${u.title}`}>
                {u.chapters.map(c => (
                  <option key={c.number} value={c.number}>
                    Ch {c.number}: {c.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>

          {/* Section Selector Dropdown */}
          <select
            value={currentSection?.number || '20.4'}
            onChange={(e) => setActiveSection(e.target.value)}
            style={{
              background: 'var(--bg-input)',
              color: 'var(--text-primary)',
              border: '1px solid var(--ui-border-input)',
              borderRadius: '4px',
              padding: '4px 8px',
              fontSize: '11.5px',
              cursor: 'pointer',
              maxWidth: '320px'
            }}
            title="Select Section"
          >
            {currentChapter?.sections.map(s => (
              <option key={s.number} value={s.number}>
                §{s.number}: {s.title} {s.isLinked ? '★ [AI Linked]' : ''}
              </option>
            ))}
          </select>

          {isLinked && (
            <span
              style={{
                fontSize: '10.5px',
                padding: '2px 6px',
                borderRadius: '3px',
                backgroundColor: 'color-mix(in srgb, var(--accent-success) 15%, transparent)',
                color: 'var(--accent-success)',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <CheckCircle2 size={11} />
              AI Linked
            </span>
          )}
        </div>

        {/* View Mode Tabs (Text, Reflexes, Compare Books, Review Queue) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ display: 'flex', backgroundColor: 'var(--bg-input)', borderRadius: '4px', padding: '2px', border: '1px solid var(--ui-border-input)' }}>
            <button
              onClick={() => setActiveTab('text')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                padding: '3px 8px',
                border: 'none',
                borderRadius: '3px',
                background: activeTab === 'text' ? 'var(--accent-active)' : 'transparent',
                color: activeTab === 'text' ? 'var(--text-on-accent)' : 'var(--text-secondary)',
                fontSize: '11px',
                fontWeight: activeTab === 'text' ? 600 : 400,
                cursor: 'pointer'
              }}
            >
              <BookOpen size={12} />
              <span>Text</span>
            </button>

            {bundle && bundle.reflexArcs.length > 0 && (
              <button
                onClick={() => setActiveTab('reflexes')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '3px 8px',
                  border: 'none',
                  borderRadius: '3px',
                  background: activeTab === 'reflexes' ? 'var(--accent-active)' : 'transparent',
                  color: activeTab === 'reflexes' ? 'var(--text-on-accent)' : 'var(--text-secondary)',
                  fontSize: '11px',
                  fontWeight: activeTab === 'reflexes' ? 600 : 400,
                  cursor: 'pointer'
                }}
              >
                <GitBranch size={12} />
                <span>Reflexes ({bundle.reflexArcs.length})</span>
              </button>
            )}

            <button
              onClick={() => setActiveTab('compare')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                padding: '3px 8px',
                border: 'none',
                borderRadius: '3px',
                background: activeTab === 'compare' ? 'var(--accent-active)' : 'transparent',
                color: activeTab === 'compare' ? 'var(--text-on-accent)' : 'var(--text-secondary)',
                fontSize: '11px',
                fontWeight: activeTab === 'compare' ? 600 : 400,
                cursor: 'pointer'
              }}
              title="Compare OpenStax vs Boundless textbooks side by side"
            >
              <GitCompare size={12} />
              <span>Compare Books</span>
            </button>

            <button
              onClick={() => setActiveTab('review')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                padding: '3px 8px',
                border: 'none',
                borderRadius: '3px',
                background: activeTab === 'review' ? 'var(--accent-active)' : 'transparent',
                color: activeTab === 'review' ? 'var(--text-on-accent)' : 'var(--text-secondary)',
                fontSize: '11px',
                fontWeight: activeTab === 'review' ? 600 : 400,
                cursor: 'pointer'
              }}
              title="Review machine discrepancies and community flags"
            >
              <Flag size={12} />
              <span>Review Queue ({openFlagsCount})</span>
            </button>
          </div>

          <a
            href={
              isLinked && bundle
                ? bundle.sourceUrl
                : `https://openstax.org/books/anatomy-and-physiology-2e/pages/${currentSection?.slug || '1-introduction'}`
            }
            target="_blank"
            rel="noopener noreferrer"
            style={{
              color: 'var(--text-interactive)',
              fontSize: '11.5px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              textDecoration: 'none'
            }}
            onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
            onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
            title="Read on OpenStax"
          >
            <span>OpenStax</span>
            <ExternalLink size={11} />
          </a>
        </div>
      </div>

      {/* Main Content Area */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>
        {/* Text View Tab */}
        {activeTab === 'text' && (
          <div style={{ maxWidth: '860px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '22px' }}>
            {/* Attribution note */}
            <div
              style={{
                padding: '8px 12px',
                backgroundColor: 'var(--bg-shell)',
                border: '1px solid var(--ui-border)',
                borderRadius: '4px',
                fontSize: '11.5px',
                color: 'var(--text-secondary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}
            >
              <div>
                Textbook Source: <strong>{book.title}</strong> by {book.authors}. Licensed under{' '}
                <a
                  href={book.licenseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'var(--text-interactive)' }}
                >
                  {book.license}
                </a>.
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: isLinked ? 'var(--accent-success)' : 'var(--text-secondary)' }}>
                {isLinked ? <CheckCircle2 size={12} /> : <BookOpen size={12} />}
                <span>{isLinked ? 'AI extracted & cross-checked' : 'Whole Book Reader'}</span>
              </div>
            </div>

            {/* If section is linked, render detailed passages with interactive 3D lights & flags */}
            {isLinked && bundle ? (
              bundle.passages.map((passage: TextbookPassage) => {
                const isActive = activePassageId === passage.id
                const hasFlag = passage.crossCheck.status === 'flagged' || passage.crossCheck.status === 'disagreement'

                return (
                  <article
                    key={passage.id}
                    ref={(el) => { passageRefs.current[passage.id] = el }}
                    onClick={() => selectPassage(passage.id, true)}
                    style={{
                      padding: '16px 18px',
                      borderRadius: '6px',
                      border: isActive ? '1px solid var(--accent-active)' : '1px solid var(--ui-border)',
                      backgroundColor: isActive
                        ? 'color-mix(in srgb, var(--accent-active) 4%, var(--bg-elevated))'
                        : 'var(--bg-elevated)',
                      boxShadow: isActive ? '0 4px 16px var(--ui-shadow)' : 'none',
                      cursor: 'pointer',
                      transition: 'border-color 0.15s ease, background-color 0.15s ease',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px'
                    }}
                  >
                    {/* Passage Header */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                        §{bundle.section}.{passage.sectionIndex}: {passage.heading}
                      </h2>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {hasFlag ? (
                          <span
                            style={{
                              fontSize: '10px',
                              fontWeight: 600,
                              padding: '1px 6px',
                              borderRadius: '3px',
                              backgroundColor: 'color-mix(in srgb, var(--accent-alert) 15%, transparent)',
                              color: 'var(--accent-alert)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '3px'
                            }}
                          >
                            <AlertTriangle size={10} />
                            <span>Disagreement Flagged</span>
                          </span>
                        ) : (
                          <span
                            style={{
                              fontSize: '10px',
                              fontWeight: 600,
                              padding: '1px 6px',
                              borderRadius: '3px',
                              backgroundColor: 'color-mix(in srgb, var(--accent-success) 12%, transparent)',
                              color: 'var(--accent-success)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '3px'
                            }}
                          >
                            <CheckCircle2 size={10} />
                            <span>Agreed</span>
                          </span>
                        )}

                        <FlagButton
                          targetType="passage"
                          targetId={passage.id}
                          targetLabel={`§${bundle.section}.${passage.sectionIndex} ${passage.heading}`}
                          sourceId="openstax_ap2e"
                          sourceTitle={`OpenStax A&P 2e §${bundle.section}`}
                          sourceUrl={passage.source.url}
                          currentValue={passage.text}
                          buttonStyle="pill"
                        />

                        <a
                          href={passage.source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center' }}
                          title="View passage on OpenStax"
                        >
                          <ExternalLink size={12} />
                        </a>
                      </div>
                    </div>

                    {/* Passage Paragraph Text */}
                    <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.65, color: 'var(--text-primary)' }}>
                      {passage.text}
                    </p>

                    {/* Mentioned Structures Bar (Interactive 3D Lights) */}
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: '6px',
                        paddingTop: '6px',
                        borderTop: '1px solid var(--ui-border)'
                      }}
                    >
                      <span style={{ fontSize: '11px', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <Layers size={11} />
                        <span>Structures mentioned:</span>
                      </span>

                      {passage.structuresMentioned.map(mention => {
                        const isMarked = markedEntityIds.includes(mention.entityId)
                        return (
                          <div
                            key={mention.entityId}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleFocusStructure(mention.entityId)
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
                              title={`Click to focus camera and select ${mention.entityName} in 3D`}
                            >
                              <span>{mention.entityName}</span>
                              <Crosshair size={10} />
                            </button>

                            <FlagButton
                              targetType="structure_mention"
                              targetId={mention.entityId}
                              targetLabel={mention.entityName}
                              sourceId="openstax_ap2e"
                              sourceTitle={`OpenStax §${bundle.section}`}
                              sourceUrl={mention.sourceLink}
                              currentValue={mention.term}
                              buttonStyle="icon"
                            />
                          </div>
                        )
                      })}
                    </div>

                    {/* Disagreement / Review Detail if flagged */}
                    {passage.structuresMentioned.some(m => m.crossCheck.detail) && (
                      <div
                        style={{
                          padding: '6px 10px',
                          backgroundColor: 'color-mix(in srgb, var(--accent-alert) 8%, transparent)',
                          borderLeft: '2px solid var(--accent-alert)',
                          borderRadius: '0 3px 3px 0',
                          fontSize: '11px',
                          color: 'var(--text-secondary)'
                        }}
                      >
                        {passage.structuresMentioned.find(m => m.crossCheck.detail)?.crossCheck.detail}
                      </div>
                    )}
                  </article>
                )
              })
            ) : (
              /* Unlinked section whole-book reading view */
              <article
                style={{
                  padding: '24px 28px',
                  borderRadius: '6px',
                  border: '1px solid var(--ui-border)',
                  backgroundColor: 'var(--bg-elevated)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '16px'
                }}
              >
                <div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    OpenStax Anatomy and Physiology 2e &bull; Chapter {currentChapter?.number}
                  </div>
                  <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    Section {currentSection?.number}: {currentSection?.title}
                  </h2>
                </div>

                <div
                  style={{
                    padding: '10px 14px',
                    backgroundColor: 'color-mix(in srgb, var(--accent-active) 8%, transparent)',
                    borderLeft: '3px solid var(--accent-active)',
                    borderRadius: '0 4px 4px 0',
                    fontSize: '12.5px',
                    lineHeight: 1.55,
                    color: 'var(--text-primary)'
                  }}
                >
                  <strong>Section Overview: </strong> {currentSection?.summary}
                </div>

                <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.7, color: 'var(--text-primary)' }}>
                  This section is part of the complete OpenStax <em>Anatomy and Physiology 2e</em> textbook, integrated into 3DNS under CC BY 4.0.
                  Detailed AI structure linking, reflex arc extraction, and dual machine cross-check comparisons grow chapter by chapter.
                </p>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setActiveSection('20.4')}
                    style={{
                      background: 'var(--accent-active)',
                      color: 'var(--text-on-accent)',
                      border: 'none',
                      borderRadius: '4px',
                      padding: '6px 12px',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    View Section 20.4 (AI Linked &amp; 3D Lit) &rarr;
                  </button>

                  <a
                    href={`https://openstax.org/books/anatomy-and-physiology-2e/pages/${currentSection?.slug || '1-introduction'}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      color: 'var(--text-interactive)',
                      fontSize: '12px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      textDecoration: 'none'
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
                    onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
                  >
                    <span>Read complete section on OpenStax</span>
                    <ExternalLink size={12} />
                  </a>
                </div>
              </article>
            )}
          </div>
        )}

        {/* Reflex Arcs View */}
        {activeTab === 'reflexes' && bundle && (
          <div style={{ maxWidth: '860px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '18px' }}>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
              Functional negative feedback reflex arcs extracted from OpenStax §{bundle.section}. Selecting an arc lights all involved sensors, integration centers, efferent nerves, and effectors in open canvases.
            </div>

            {bundle.reflexArcs.map((arc: TextbookReflexArc) => {
              const isSelected = activeReflexArcId === arc.id
              return (
                <div
                  key={arc.id}
                  onClick={() => selectReflexArc(arc.id)}
                  style={{
                    padding: '16px 18px',
                    borderRadius: '6px',
                    border: isSelected ? '1px solid var(--accent-active)' : '1px solid var(--ui-border)',
                    backgroundColor: 'var(--bg-elevated)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <GitBranch size={15} color="var(--accent-active)" />
                      <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {arc.name}
                      </h3>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <FlagButton
                        targetType="reflex_arc"
                        targetId={arc.id}
                        targetLabel={arc.name}
                        sourceId="openstax_ap2e"
                        sourceTitle={arc.source}
                        currentValue={`Stimulus: ${arc.stimulus} -> Response: ${arc.response}`}
                        buttonStyle="pill"
                      />
                      <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                        {arc.source}
                      </span>
                    </div>
                  </div>

                  {/* Stimulus & Outcome summary */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '12px' }}>
                    <div style={{ padding: '8px 10px', backgroundColor: 'var(--bg-shell)', borderRadius: '4px' }}>
                      <strong style={{ display: 'block', color: 'var(--text-secondary)', marginBottom: '2px' }}>Stimulus:</strong>
                      <span>{arc.stimulus}</span>
                    </div>
                    <div style={{ padding: '8px 10px', backgroundColor: 'var(--bg-shell)', borderRadius: '4px' }}>
                      <strong style={{ display: 'block', color: 'var(--accent-success)', marginBottom: '2px' }}>Homeostatic Outcome:</strong>
                      <span>{arc.outcome}</span>
                    </div>
                  </div>

                  {/* Reflex Arc Component Chain */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '11.5px', marginTop: '2px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ minWidth: '85px', color: 'var(--text-secondary)', fontWeight: 500 }}>Sensors:</span>
                      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                        {arc.sensors.map(id => (
                          <span key={id} style={{ padding: '1px 6px', borderRadius: '3px', backgroundColor: 'var(--bg-input)', border: '1px solid var(--ui-border-input)' }}>
                            {id}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ minWidth: '85px', color: 'var(--text-secondary)', fontWeight: 500 }}>Afferents:</span>
                      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                        {arc.afferent.map(id => (
                          <span key={id} style={{ padding: '1px 6px', borderRadius: '3px', backgroundColor: 'var(--bg-input)', border: '1px solid var(--ui-border-input)' }}>
                            {id}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ minWidth: '85px', color: 'var(--text-secondary)', fontWeight: 500 }}>Integrator:</span>
                      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                        {arc.integrator.map(id => (
                          <span key={id} style={{ padding: '1px 6px', borderRadius: '3px', backgroundColor: 'var(--bg-input)', border: '1px solid var(--ui-border-input)' }}>
                            {id}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ minWidth: '85px', color: 'var(--text-secondary)', fontWeight: 500 }}>Efferents:</span>
                      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                        {arc.efferent.map(id => (
                          <span key={id} style={{ padding: '1px 6px', borderRadius: '3px', backgroundColor: 'var(--bg-input)', border: '1px solid var(--ui-border-input)' }}>
                            {id}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ minWidth: '85px', color: 'var(--text-secondary)', fontWeight: 500 }}>Effectors:</span>
                      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                        {arc.effectors.map(id => (
                          <span key={id} style={{ padding: '1px 6px', borderRadius: '3px', backgroundColor: 'var(--bg-input)', border: '1px solid var(--ui-border-input)' }}>
                            {id}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Compare Sources View Tab */}
        {activeTab === 'compare' && (
          <TextbookComparisonView />
        )}

        {/* Community Review Queue View Tab */}
        {activeTab === 'review' && (
          <div style={{ maxWidth: '880px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Header & Export Actions */}
            <div
              style={{
                padding: '14px 16px',
                borderRadius: '6px',
                backgroundColor: 'var(--bg-shell)',
                border: '1px solid var(--ui-border)',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    Community &amp; Machine Review Queue
                  </h2>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    Peer review system: machines flag model disagreements, while students and experts flag errors or suggest updates.
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={handleCopyContribution}
                    style={{
                      background: 'var(--accent-active)',
                      color: 'var(--text-on-accent)',
                      border: 'none',
                      borderRadius: '4px',
                      padding: '6px 12px',
                      fontSize: '11.5px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px'
                    }}
                    title="Copy formatted markdown to paste directly into GitHub Issue"
                  >
                    {copiedExport ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedExport ? 'Copied to Clipboard!' : 'Copy Contribution Markdown'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    style={{
                      background: 'var(--bg-input)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--ui-border-input)',
                      borderRadius: '4px',
                      padding: '6px 10px',
                      fontSize: '11.5px',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                    title="Download raw flags JSON payload"
                  >
                    <Download size={12} />
                    <span>Export JSON</span>
                  </button>
                </div>
              </div>

              {/* Filter pills */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', paddingTop: '4px' }}>
                <span style={{ fontSize: '11px', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Filter size={11} />
                  <span>Filter:</span>
                </span>

                {(['all', 'open', 'community', 'machine'] as const).map(f => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setReviewFilter(f)}
                    style={{
                      background: reviewFilter === f ? 'var(--accent-active)' : 'var(--bg-input)',
                      color: reviewFilter === f ? 'var(--text-on-accent)' : 'var(--text-secondary)',
                      border: '1px solid var(--ui-border-input)',
                      borderRadius: '3px',
                      padding: '2px 8px',
                      fontSize: '11px',
                      textTransform: 'capitalize',
                      cursor: 'pointer'
                    }}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {/* Flags list */}
            {filteredFlags.length === 0 ? (
              <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '13px' }}>
                No review flags match the current filter.
              </div>
            ) : (
              filteredFlags.map((flag: ReviewFlag) => {
                const isOpen = flag.status === 'open'
                const isMachine = flag.flagType === 'machine_discrepancy'

                return (
                  <div
                    key={flag.id}
                    style={{
                      padding: '14px 16px',
                      backgroundColor: 'var(--bg-elevated)',
                      border: isOpen ? '1px solid var(--accent-alert)' : '1px solid var(--ui-border)',
                      borderRadius: '6px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px'
                    }}
                  >
                    {/* Header line */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span
                          style={{
                            fontSize: '10px',
                            fontWeight: 600,
                            padding: '1px 5px',
                            borderRadius: '3px',
                            backgroundColor: isMachine
                              ? 'color-mix(in srgb, var(--accent-active) 15%, transparent)'
                              : 'color-mix(in srgb, var(--accent-alert) 18%, transparent)',
                            color: isMachine ? 'var(--accent-active)' : 'var(--accent-alert)',
                            textTransform: 'uppercase'
                          }}
                        >
                          {isMachine ? 'Machine Discrepancy' : 'Community Flag'}
                        </span>

                        <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                          {flag.targetLabel || flag.targetId}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span
                          style={{
                            fontSize: '10.5px',
                            padding: '1px 6px',
                            borderRadius: '3px',
                            backgroundColor: isOpen
                              ? 'color-mix(in srgb, var(--accent-alert) 12%, transparent)'
                              : 'color-mix(in srgb, var(--accent-success) 12%, transparent)',
                            color: isOpen ? 'var(--accent-alert)' : 'var(--accent-success)',
                            fontWeight: 600
                          }}
                        >
                          {isOpen ? 'Open for Review' : 'Resolved'}
                        </span>

                        {isOpen ? (
                          <button
                            type="button"
                            onClick={() => resolveFlag(flag.id)}
                            style={{
                              background: 'transparent',
                              border: '1px solid var(--ui-border)',
                              borderRadius: '3px',
                              padding: '2px 8px',
                              fontSize: '11px',
                              color: 'var(--text-secondary)',
                              cursor: 'pointer'
                            }}
                          >
                            Mark Resolved
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => reopenFlag(flag.id)}
                            style={{
                              background: 'transparent',
                              border: '1px solid var(--ui-border)',
                              borderRadius: '3px',
                              padding: '2px 8px',
                              fontSize: '11px',
                              color: 'var(--text-secondary)',
                              cursor: 'pointer'
                            }}
                          >
                            Reopen
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => removeFlag(flag.id)}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            fontSize: '11px',
                            color: 'var(--text-secondary)',
                            cursor: 'pointer',
                            padding: '2px 4px'
                          }}
                          title="Delete flag"
                        >
                          &times;
                        </button>
                      </div>
                    </div>

                    {/* Source & Field info */}
                    <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                      {flag.sourceTitle && (
                        <span>
                          Source: <strong>{flag.sourceTitle}</strong>
                        </span>
                      )}
                      <span>
                        Issue Category: <strong>{flag.issueCategory.replace('_', ' ')}</strong>
                      </span>
                      {flag.author && (
                        <span>
                          Reported by: <strong>{flag.author}</strong>
                        </span>
                      )}
                    </div>

                    {/* Current value */}
                    {flag.currentValue && (
                      <div style={{ fontSize: '12px', color: 'var(--text-primary)' }}>
                        <strong>Current claim: </strong>
                        <span style={{ fontStyle: 'italic' }}>&ldquo;{flag.currentValue}&rdquo;</span>
                      </div>
                    )}

                    {/* Comment */}
                    <div style={{ fontSize: '12px', color: 'var(--text-primary)', lineHeight: 1.5 }}>
                      <strong>Note: </strong> {flag.comment}
                    </div>

                    {/* Proposed Correction */}
                    {flag.proposedCorrection && (
                      <div
                        style={{
                          fontSize: '11.5px',
                          color: 'var(--accent-success)',
                          backgroundColor: 'color-mix(in srgb, var(--accent-success) 8%, transparent)',
                          padding: '6px 10px',
                          borderRadius: '4px'
                        }}
                      >
                        <strong>Suggested Correction: </strong> {flag.proposedCorrection}
                      </div>
                    )}

                    {/* Citation */}
                    {flag.citation && (
                      <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                        <strong>Citation: </strong> {flag.citation}
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>
        )}
      </div>
    </div>
  )
}
