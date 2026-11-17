import { useState, useEffect, useRef, useMemo } from 'react'
import { Search, X, ExternalLink, Crosshair, BookOpen, Layers } from 'lucide-react'
import { useTopicRegistry } from '../store/topicRegistry'
import { useLayoutStore } from '../store/layoutStore'
import { useStore } from '../store/useStore'
import { hierarchyData } from '../store/entityRegistry'
import { findNodeAndPath } from '../utils/treeUtils'
import type { TopicSearchResult, TopicHighlightedEntity } from '../types/topic'

export function TopicSearch() {
  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<'sources' | 'structures'>('sources')
  const [selectedResultIndex, setSelectedResultIndex] = useState(0)

  const searchInputRef = useRef<HTMLInputElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)

  const searchTopics = useTopicRegistry(s => s.searchTopics)
  const activeSearch = useTopicRegistry(s => s.activeSearch)
  const setActiveSearch = useTopicRegistry(s => s.setActiveSearch)
  const clearActiveSearch = useTopicRegistry(s => s.clearActiveSearch)

  const setSelectedNodeId = useStore(s => s.setSelectedNodeId)
  const setTargetBounds = useStore(s => s.setTargetBounds)
  const openPanel = useLayoutStore(s => s.openPanel)

  // Listen for Ctrl+K shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        searchInputRef.current?.focus()
        setIsOpen(true)
      } else if (e.key === 'Escape' && isOpen) {
        setIsOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen])

  // Click outside to close dropdown
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node) &&
        searchInputRef.current &&
        !searchInputRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false)
      }
    }
    window.addEventListener('mousedown', handleClickOutside)
    return () => window.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Execute search when query changes
  const searchResults: TopicSearchResult[] = useMemo(() => {
    if (!query.trim()) {
      if (activeSearch) return [activeSearch]
      return []
    }
    return searchTopics(query)
  }, [query, searchTopics, activeSearch])

  const currentResult: TopicSearchResult | undefined = searchResults[selectedResultIndex] || searchResults[0]

  const handleSelectTopic = (result: TopicSearchResult) => {
    setActiveSearch(result)
    setIsOpen(true)
  }

  const handleClear = () => {
    setQuery('')
    clearActiveSearch()
    setIsOpen(false)
  }

  const handleFocusEntity = (entity: TopicHighlightedEntity) => {
    const nodeInfo = findNodeAndPath(hierarchyData, entity.entityId)
    if (nodeInfo?.node?.center) {
      setTargetBounds({
        center: nodeInfo.node.center,
        radius: nodeInfo.node.radius || 0.1
      })
    }
    setSelectedNodeId(entity.entityId)
  }

  return (
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
      {/* Search Input Box in Top Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          backgroundColor: 'var(--bg-input)',
          border: isOpen ? '1px solid var(--accent-active)' : '1px solid var(--ui-border-input)',
          borderRadius: '4px',
          padding: '2px 8px',
          width: '280px',
          height: '24px',
          boxSizing: 'border-box',
          transition: 'border-color 0.15s ease, width 0.15s ease'
        }}
      >
        <Search size={13} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
        <input
          ref={searchInputRef}
          type="text"
          value={query}
          placeholder={activeSearch ? `Topic: ${activeSearch.topic.label}` : 'Search topic (e.g. baroreflex)...'}
          onChange={(e) => {
            setQuery(e.target.value)
            setIsOpen(true)
            setSelectedResultIndex(0)
          }}
          onFocus={() => setIsOpen(true)}
          style={{
            background: 'none',
            border: 'none',
            outline: 'none',
            color: 'var(--text-primary)',
            fontSize: '11.5px',
            width: '100%',
            padding: 0
          }}
        />

        {activeSearch && !query && (
          <span
            style={{
              backgroundColor: 'color-mix(in srgb, var(--accent-active) 18%, transparent)',
              color: 'var(--accent-active)',
              fontSize: '10px',
              fontWeight: 600,
              padding: '1px 5px',
              borderRadius: '3px',
              whiteSpace: 'nowrap',
              flexShrink: 0
            }}
          >
            {activeSearch.highlightedEntities.length} lit
          </span>
        )}

        {(query || activeSearch) ? (
          <button
            type="button"
            onClick={handleClear}
            title="Clear topic search and highlights"
            style={{
              background: 'none',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              color: 'var(--text-secondary)',
              display: 'flex',
              alignItems: 'center'
            }}
          >
            <X size={13} />
          </button>
        ) : (
          <kbd
            style={{
              fontSize: '9.5px',
              padding: '1px 4px',
              borderRadius: '3px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--ui-border)',
              color: 'var(--text-muted)',
              fontFamily: 'monospace',
              flexShrink: 0
            }}
          >
            Ctrl+K
          </kbd>
        )}
      </div>

      {/* Dropdown Popover */}
      {isOpen && (
        <div
          ref={dropdownRef}
          style={{
            position: 'absolute',
            top: '28px',
            left: 0,
            width: '460px',
            maxHeight: '480px',
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--ui-border)',
            borderRadius: '6px',
            boxShadow: '0 8px 24px var(--ui-shadow)',
            zIndex: 1000,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden'
          }}
        >
          {/* Topic Candidates List (when multiple matches exist) */}
          {searchResults.length > 1 && (
            <div
              style={{
                display: 'flex',
                gap: '4px',
                padding: '6px 8px',
                borderBottom: '1px solid var(--ui-border)',
                backgroundColor: 'var(--bg-shell)',
                overflowX: 'auto',
                flexShrink: 0
              }}
            >
              {searchResults.slice(0, 5).map((res, idx) => (
                <button
                  key={`${res.topic.authority}:${res.topic.id}`}
                  onClick={() => {
                    setSelectedResultIndex(idx)
                    handleSelectTopic(res)
                  }}
                  style={{
                    background: selectedResultIndex === idx ? 'var(--accent-active)' : 'var(--bg-input)',
                    color: selectedResultIndex === idx ? 'var(--text-on-accent)' : 'var(--text-primary)',
                    border: '1px solid var(--ui-border-input)',
                    borderRadius: '4px',
                    fontSize: '11px',
                    padding: '2px 8px',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {res.topic.label || res.topic.id}
                </button>
              ))}
            </div>
          )}

          {/* Active Topic Header */}
          {currentResult ? (
            <>
              <div
                style={{
                  padding: '10px 12px 8px',
                  borderBottom: '1px solid var(--ui-border)',
                  backgroundColor: 'var(--bg-elevated)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                      {currentResult.topic.label || currentResult.topic.id}
                    </span>
                    <span
                      style={{
                        fontSize: '10px',
                        padding: '1px 6px',
                        borderRadius: '3px',
                        backgroundColor: 'color-mix(in srgb, var(--accent-active) 15%, transparent)',
                        color: 'var(--accent-active)',
                        fontWeight: 600
                      }}
                    >
                      {currentResult.topic.authority}:{currentResult.topic.id}
                    </span>
                  </div>

                  <div style={{ display: 'flex', gap: '6px' }}>
                    {activeSearch?.topic.id !== currentResult.topic.id ? (
                      <button
                        onClick={() => handleSelectTopic(currentResult)}
                        style={{
                          background: 'var(--accent-active)',
                          color: 'var(--text-on-accent)',
                          border: 'none',
                          borderRadius: '3px',
                          fontSize: '11px',
                          padding: '2px 8px',
                          cursor: 'pointer'
                        }}
                      >
                        Light in Canvases
                      </button>
                    ) : (
                      <button
                        onClick={clearActiveSearch}
                        style={{
                          background: 'var(--bg-input)',
                          color: 'var(--text-secondary)',
                          border: '1px solid var(--ui-border)',
                          borderRadius: '3px',
                          fontSize: '11px',
                          padding: '2px 8px',
                          cursor: 'pointer'
                        }}
                      >
                        Clear Highlights
                      </button>
                    )}
                  </div>
                </div>

                {/* Tab Switcher */}
                <div style={{ display: 'flex', gap: '12px', marginTop: '8px', fontSize: '11.5px' }}>
                  <button
                    onClick={() => setActiveTab('sources')}
                    style={{
                      background: 'none',
                      border: 'none',
                      borderBottom: activeTab === 'sources' ? '2px solid var(--accent-active)' : '2px solid transparent',
                      padding: '4px 2px',
                      color: activeTab === 'sources' ? 'var(--text-primary)' : 'var(--text-secondary)',
                      fontWeight: activeTab === 'sources' ? 600 : 400,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <BookOpen size={12} />
                    <span>Tagged Sources ({currentResult.sources.length})</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('structures')}
                    style={{
                      background: 'none',
                      border: 'none',
                      borderBottom: activeTab === 'structures' ? '2px solid var(--accent-active)' : '2px solid transparent',
                      padding: '4px 2px',
                      color: activeTab === 'structures' ? 'var(--text-primary)' : 'var(--text-secondary)',
                      fontWeight: activeTab === 'structures' ? 600 : 400,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <Layers size={12} />
                    <span>Lit Structures ({currentResult.highlightedEntities.length})</span>
                  </button>
                </div>
              </div>

              {/* Tab Content Body */}
              <div style={{ padding: '10px 12px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {activeTab === 'sources' ? (
                  currentResult.sources.length === 0 ? (
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)', padding: '12px 0', textAlign: 'center' }}>
                      No tagged sources found for this topic.
                    </div>
                  ) : (
                    currentResult.sources.map(src => (
                      <div
                        key={src.id}
                        style={{
                          padding: '8px 10px',
                          backgroundColor: 'var(--bg-shell)',
                          border: '1px solid var(--ui-border)',
                          borderRadius: '4px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '4px'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px' }}>
                          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>
                            {src.open ? (
                              <button
                                type="button"
                                onClick={() => {
                                  openPanel(src.open!.panel, src.open!.ref)
                                  setIsOpen(false)
                                }}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  padding: 0,
                                  textAlign: 'left',
                                  fontSize: 'inherit',
                                  fontWeight: 'inherit',
                                  color: 'var(--text-interactive)',
                                  cursor: 'pointer'
                                }}
                                onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
                                onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
                                title="Open in reader"
                              >
                                {src.title}
                              </button>
                            ) : src.url ? (
                              <a
                                href={src.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ color: 'var(--text-interactive)', textDecoration: 'none' }}
                                onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
                                onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
                              >
                                {src.title}
                              </a>
                            ) : (
                              src.title
                            )}
                          </span>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                            {src.open && (
                              <button
                                type="button"
                                onClick={() => {
                                  openPanel(src.open!.panel, src.open!.ref)
                                  setIsOpen(false)
                                }}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  padding: 0,
                                  color: 'var(--text-interactive)',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center'
                                }}
                                title="Open in reader"
                              >
                                <BookOpen size={12} />
                              </button>
                            )}
                            {src.url && (
                              <a
                                href={src.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center' }}
                                title="Open original source"
                              >
                                <ExternalLink size={12} />
                              </a>
                            )}
                          </div>
                        </div>

                        {src.authors && (
                          <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                            {src.authors} {src.year ? `(${src.year})` : ''}
                            {src.kind && <span style={{ marginLeft: '6px', textTransform: 'capitalize' }}>· {src.kind.replace(/_/g, ' ')}</span>}
                          </div>
                        )}

                        {src.excerpt && (
                          <div style={{ fontSize: '11.5px', lineHeight: 1.4, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {src.excerpt}
                          </div>
                        )}
                      </div>
                    ))
                  )
                ) : (
                  currentResult.highlightedEntities.length === 0 ? (
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)', padding: '12px 0', textAlign: 'center' }}>
                      No anatomical structures associated with this topic yet.
                    </div>
                  ) : (
                    currentResult.highlightedEntities.map(ent => (
                      <div
                        key={ent.entityId}
                        style={{
                          padding: '8px 10px',
                          backgroundColor: 'var(--bg-shell)',
                          border: '1px solid var(--ui-border)',
                          borderRadius: '4px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '4px'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>
                              {ent.entityName || ent.entityId}
                            </span>
                            {ent.role && (
                              <span
                                style={{
                                  fontSize: '9.5px',
                                  padding: '1px 5px',
                                  borderRadius: '3px',
                                  backgroundColor: 'color-mix(in srgb, var(--accent-selection) 15%, transparent)',
                                  color: 'var(--accent-selection)',
                                  textTransform: 'uppercase',
                                  fontWeight: 600
                                }}
                              >
                                {ent.role}
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => handleFocusEntity(ent)}
                            style={{
                              background: 'var(--bg-input)',
                              border: '1px solid var(--ui-border)',
                              borderRadius: '3px',
                              color: 'var(--text-interactive)',
                              fontSize: '11px',
                              padding: '2px 6px',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}
                            title="Focus camera in 3D"
                          >
                            <Crosshair size={11} />
                            <span>Focus</span>
                          </button>
                        </div>

                        {/* Why highlighted explanation */}
                        <div style={{ fontSize: '11.5px', lineHeight: 1.45, color: 'var(--text-primary)' }}>
                          <strong style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Why: </strong>
                          {ent.why}
                        </div>

                        {/* Source citations */}
                        {ent.sourceTitles && ent.sourceTitles.length > 0 && (
                          <div style={{ fontSize: '10.5px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                            <strong style={{ color: 'var(--text-muted)' }}>Source: </strong>
                            {ent.sourceTitles.join('; ')}
                          </div>
                        )}
                      </div>
                    ))
                  )
                )}
              </div>
            </>
          ) : (
            <div style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '12px' }}>
              No topic found matching &ldquo;{query}&rdquo;.
              <div style={{ marginTop: '6px', fontSize: '11px', color: 'var(--text-muted)' }}>
                Try searching for &ldquo;baroreflex&rdquo;, &ldquo;carotid&rdquo;, or &ldquo;Q808725&rdquo;.
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Floating badge rendered over the 3D canvas when structures are lit by a topic search.
 */
export function TopicCanvasBadge() {
  const activeSearch = useTopicRegistry(s => s.activeSearch)
  const clearActiveSearch = useTopicRegistry(s => s.clearActiveSearch)
  const [isExpanded, setIsExpanded] = useState(false)

  if (!activeSearch) return null

  return (
    <div
      style={{
        position: 'absolute',
        top: '36px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 15,
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        backgroundColor: 'color-mix(in srgb, var(--bg-elevated) 90%, transparent)',
        backdropFilter: 'blur(8px)',
        border: '1px solid var(--accent-active)',
        borderRadius: '16px',
        padding: '3px 12px',
        fontSize: '11.5px',
        boxShadow: '0 4px 12px var(--ui-shadow)',
        color: 'var(--text-primary)'
      }}
    >
      <span
        style={{
          width: '7px',
          height: '7px',
          borderRadius: '50%',
          backgroundColor: 'var(--accent-active)',
          flexShrink: 0
        }}
      />
      <span>
        Topic: <strong style={{ color: 'var(--accent-active)' }}>{activeSearch.topic.label}</strong> (
        {activeSearch.highlightedEntities.length} structures lit)
      </span>

      <button
        onClick={() => setIsExpanded(!isExpanded)}
        style={{
          background: 'none',
          border: 'none',
          padding: '0 4px',
          color: 'var(--text-interactive)',
          fontSize: '11px',
          cursor: 'pointer',
          textDecoration: 'underline'
        }}
      >
        {isExpanded ? 'Hide' : 'Details'}
      </button>

      <button
        onClick={() => clearActiveSearch()}
        title="Clear topic highlights"
        style={{
          background: 'none',
          border: 'none',
          padding: 0,
          color: 'var(--text-secondary)',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center'
        }}
      >
        <X size={12} />
      </button>

      {isExpanded && (
        <div
          style={{
            position: 'absolute',
            top: '32px',
            left: '50%',
            transform: 'translateX(-50%)',
            width: '380px',
            maxHeight: '300px',
            overflowY: 'auto',
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--ui-border)',
            borderRadius: '6px',
            padding: '10px 12px',
            boxShadow: '0 8px 24px var(--ui-shadow)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px'
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--accent-active)', textTransform: 'uppercase' }}>
            Highlighted for {activeSearch.topic.label}
          </div>
          {activeSearch.highlightedEntities.map(e => (
            <div key={e.entityId} style={{ fontSize: '11px', borderBottom: '1px solid var(--ui-border)', paddingBottom: '4px' }}>
              <strong>{e.entityName || e.entityId}:</strong> {e.why}
              {e.sourceTitles && (
                <div style={{ color: 'var(--text-secondary)', fontSize: '10px', marginTop: '2px' }}>
                  Source: {e.sourceTitles.join('; ')}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
