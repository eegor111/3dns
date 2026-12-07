import { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { Search, X } from 'lucide-react'
import { useActiveExtensions } from '../store/extensionStore'
import { useEntityRegistry, getEntityAvailability } from '../store/entityRegistry'
import { getEntityIdsByStructure } from '../store/entityLinks'
import { hoverEntity, useStore } from '../store/useStore'
import { selectEntity } from './explorer/explorerActions'
import { AssemblyIcon } from './icons/AssemblyIcon'
import { CornersIcon, DotIcon } from './icons/EntryStateIcons'
import type { ExtensionSearchProvider, ExtensionSearchResult } from '../types/engine'

type EntryState = 'drawn' | 'off' | 'unavailable' | 'none'

interface RankedResult {
  hit: ExtensionSearchResult
  providerLabel: string
  providerPriority: number
  resolvedEntityIds: string[]
  entryState: EntryState
  effectiveScore: number
}

const MAX_PER_PROVIDER = 25
const MAX_TOTAL_RESULTS = 25

function getSearchEntryState(entityIds: string[], hasCustomAction: boolean): EntryState {
  if (entityIds.length === 0) return hasCustomAction ? 'drawn' : 'none'
  let off = false
  let known = false
  for (const id of entityIds) {
    const availability = getEntityAvailability(id)
    if (availability === 'drawn') return 'drawn'
    if (availability === 'off') off = true
    if (availability) known = true
  }
  if (!known) return 'drawn'
  return off ? 'off' : 'unavailable'
}

function renderEntryIcon(state: EntryState) {
  if (state === 'drawn') return <AssemblyIcon size={14} color="var(--tree-icon-leaf)" />
  if (state === 'off') return <AssemblyIcon size={14} color="var(--text-secondary)" />
  if (state === 'unavailable') return <CornersIcon size={14} color="var(--text-secondary)" />
  return <DotIcon size={14} color="var(--text-secondary)" />
}

function stateScoreBoost(state: EntryState): number {
  if (state === 'drawn') return 4
  if (state === 'off') return 2
  if (state === 'unavailable') return 1
  return 0
}

function pickBestEntityId(entityIds: string[]): string | undefined {
  if (entityIds.length === 0) return undefined
  return entityIds.find(id => getEntityAvailability(id) === 'drawn') ?? entityIds[0]
}

export function GlobalSearch() {
  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [loadTick, setLoadTick] = useState(0)
  const [loadingCount, setLoadingCount] = useState(0)

  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const loadedProvidersRef = useRef<Set<string>>(new Set())

  const activeExtensions = useActiveExtensions()
  const entityRevision = useEntityRegistry(s => s.revision)

  const providers = useMemo<ExtensionSearchProvider[]>(() => {
    const list: ExtensionSearchProvider[] = []
    for (const ext of activeExtensions) {
      if (!ext.searchProviders) continue
      for (const provider of ext.searchProviders) {
        list.push(provider)
      }
    }
    list.sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0))
    return list
  }, [activeExtensions])

  // Lazy-load providers once when the user first interacts with the search bar
  const ensureProvidersLoaded = useCallback(() => {
    for (const provider of providers) {
      if (!provider.load || loadedProvidersRef.current.has(provider.id)) continue
      loadedProvidersRef.current.add(provider.id)
      setLoadingCount(c => c + 1)
      provider
        .load()
        .catch(err => {
          loadedProvidersRef.current.delete(provider.id)
          console.warn(`[search] Provider "${provider.id}" failed to load:`, err)
        })
        .finally(() => {
          setLoadingCount(c => Math.max(0, c - 1))
          setLoadTick(t => t + 1)
        })
    }
  }, [providers])

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false)
        hoverEntity(null)
      }
    }
    window.addEventListener('mousedown', handleClickOutside)
    return () => window.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const trimmed = query.trim()

  const results = useMemo<RankedResult[]>(() => {
    // Depend on entityRevision and loadTick so results refresh when data finishes loading
    void entityRevision
    void loadTick

    if (!trimmed) return []

    const byKey = new Map<string, RankedResult>()
    const unkeyed: RankedResult[] = []

    for (const provider of providers) {
      let hits: ExtensionSearchResult[]
      try {
        hits = provider.search(trimmed, MAX_PER_PROVIDER)
      } catch (err) {
        console.warn(`[search] Provider "${provider.id}" threw during search:`, err)
        continue
      }

      const priority = provider.priority ?? 0
      for (const hit of hits) {
        const resolvedEntityIds =
          hit.entityIds && hit.entityIds.length > 0
            ? hit.entityIds
            : hit.key
              ? getEntityIdsByStructure(hit.key)
              : []
        const entryState = getSearchEntryState(resolvedEntityIds, Boolean(hit.onSelect))
        const effectiveScore = hit.score + stateScoreBoost(entryState)

        const entry: RankedResult = {
          hit,
          providerLabel: provider.label,
          providerPriority: priority,
          resolvedEntityIds,
          entryState,
          effectiveScore
        }

        if (hit.key) {
          const existing = byKey.get(hit.key)
          if (!existing) {
            byKey.set(hit.key, entry)
          } else {
            // Merge: keep the higher-priority provider's label, best score, and any resolved entityIds
            const mergedIds =
              existing.resolvedEntityIds.length > 0
                ? existing.resolvedEntityIds
                : entry.resolvedEntityIds
            const preferred =
              entry.providerPriority < existing.providerPriority ? entry : existing
            const mergedState = getSearchEntryState(mergedIds, Boolean(preferred.hit.onSelect))
            byKey.set(hit.key, {
              ...preferred,
              resolvedEntityIds: mergedIds,
              entryState: mergedState,
              effectiveScore: Math.max(existing.effectiveScore, entry.effectiveScore)
            })
          }
        } else {
          unkeyed.push(entry)
        }
      }
    }

    const merged = [...byKey.values(), ...unkeyed]
    merged.sort((a, b) => {
      if (b.effectiveScore !== a.effectiveScore) return b.effectiveScore - a.effectiveScore
      if (a.providerPriority !== b.providerPriority) return a.providerPriority - b.providerPriority
      return a.hit.label.localeCompare(b.hit.label)
    })

    return merged.slice(0, MAX_TOTAL_RESULTS)
  }, [trimmed, providers, loadTick, entityRevision])

  const clampedIndex = results.length > 0 ? Math.min(activeIndex, results.length - 1) : 0

  const handleActivate = useCallback((item: RankedResult) => {
    hoverEntity(null)
    setIsOpen(false)

    if (item.hit.onSelect) {
      item.hit.onSelect()
      return
    }

    // Clear any group highlight before selecting a single entity
    if (useStore.getState().markedEntityIds.length > 0) {
      useStore.getState().setMarkedEntityIds([])
    }

    const targetId = pickBestEntityId(item.resolvedEntityIds) ?? item.hit.key
    if (targetId) {
      selectEntity(targetId)
    }
  }, [])

  const handleHover = useCallback((item: RankedResult | null) => {
    if (!item || item.resolvedEntityIds.length === 0) {
      hoverEntity(null)
      return
    }
    const anchor = pickBestEntityId(item.resolvedEntityIds) ?? item.resolvedEntityIds[0]
    hoverEntity(anchor, item.resolvedEntityIds)
  }, [])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setIsOpen(false)
      hoverEntity(null)
      inputRef.current?.blur()
      return
    }
    if (!isOpen || results.length === 0) return

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      const next = (clampedIndex + 1) % results.length
      setActiveIndex(next)
      handleHover(results[next])
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      const prev = (clampedIndex - 1 + results.length) % results.length
      setActiveIndex(prev)
      handleHover(results[prev])
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const picked = results[clampedIndex]
      if (picked) handleActivate(picked)
    }
  }

  const handleClear = () => {
    setQuery('')
    setActiveIndex(0)
    setIsOpen(false)
    hoverEntity(null)
  }

  return (
    <div ref={containerRef} style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          backgroundColor: 'var(--bg-input)',
          border: isOpen ? '1px solid var(--accent-active)' : '1px solid var(--ui-border-input)',
          borderRadius: '4px',
          padding: '2px 8px',
          width: '300px',
          height: '24px',
          boxSizing: 'border-box',
          transition: 'border-color 0.15s ease'
        }}
      >
        <Search size={13} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
        <input
          ref={inputRef}
          type="text"
          value={query}
          placeholder="Search..."
          onChange={e => {
            setQuery(e.target.value)
            setActiveIndex(0)
            setIsOpen(true)
            ensureProvidersLoaded()
          }}
          onFocus={() => {
            ensureProvidersLoaded()
            if (query.trim()) setIsOpen(true)
          }}
          onKeyDown={handleKeyDown}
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
        {query && (
          <button
            type="button"
            onClick={handleClear}
            title="Clear search"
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
        )}
      </div>

      {isOpen && trimmed && (
        <div
          onMouseLeave={() => hoverEntity(null)}
          style={{
            position: 'absolute',
            top: '28px',
            left: '50%',
            transform: 'translateX(-50%)',
            width: '420px',
            maxHeight: '380px',
            overflowY: 'auto',
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--ui-border)',
            borderRadius: '6px',
            boxShadow: '0 8px 24px var(--ui-shadow)',
            zIndex: 1000,
            padding: '4px 0'
          }}
        >
          {results.length === 0 ? (
            <div
              style={{
                padding: '14px 12px',
                textAlign: 'center',
                fontSize: '12px',
                color: 'var(--text-secondary)'
              }}
            >
              {loadingCount > 0 ? 'Loading index...' : `No matches for "${trimmed}"`}
            </div>
          ) : (
            results.map((item, idx) => {
              const isActive = idx === clampedIndex
              return (
                <button
                  key={`${item.providerLabel}:${item.hit.id}`}
                  type="button"
                  onMouseEnter={() => {
                    setActiveIndex(idx)
                    handleHover(item)
                  }}
                  onClick={() => handleActivate(item)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '6px 10px',
                    border: 'none',
                    background: isActive ? 'var(--bg-hover)' : 'transparent',
                    color: 'var(--text-primary)',
                    textAlign: 'left',
                    cursor: 'pointer'
                  }}
                >
                  <span style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center' }}>
                    {renderEntryIcon(item.entryState)}
                  </span>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: '12px',
                        fontWeight: 500,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                      }}
                    >
                      {item.hit.label}
                    </div>
                    {item.hit.subtitle && (
                      <div
                        style={{
                          fontSize: '10.5px',
                          color: 'var(--text-secondary)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis'
                        }}
                      >
                        {item.hit.subtitle}
                      </div>
                    )}
                  </div>

                  <span
                    style={{
                      flexShrink: 0,
                      fontSize: '10px',
                      padding: '1px 6px',
                      borderRadius: '3px',
                      backgroundColor: 'var(--bg-shell)',
                      border: '1px solid var(--ui-border)',
                      color: 'var(--text-secondary)'
                    }}
                  >
                    {item.providerLabel}
                  </span>
                </button>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}
