import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Plus, Search, X } from 'lucide-react'
import { ActionButton, Choice } from '@core/ui'
import { useRenderStore } from '../renderStore'
import {
  getMatcapLabel,
  getMatcapThumbUrl,
  isNeutralMatcapHash,
  loadMatcapList
} from './matcapLibrary'

type FilterTab = 'neutral' | 'all' | 'curated'

interface MatcapEntry {
  id: number
  hash: string
  label: string
  neutral: boolean
}

/**
 * Curated MatCap dropdown + "Add more" floating browser window.
 * Docked over the right edge without a full-screen backdrop so the 3D model stays visible
 * while clicking matcaps to live-preview them.
 */
export function MatcapControl() {
  const matcapId = useRenderStore(s => s.matcapId)
  const curatedMatcapIds = useRenderStore(s => s.curatedMatcapIds)
  const toggleCuratedMatcap = useRenderStore(s => s.toggleCuratedMatcap)
  const [browserOpen, setBrowserOpen] = useState(false)

  const options = useMemo(() => {
    const list = curatedMatcapIds.map(id => ({
      value: id,
      label: getMatcapLabel(id)
    }))
    if (!curatedMatcapIds.includes(matcapId)) {
      list.unshift({
        value: matcapId,
        label: `Preview: ${getMatcapLabel(matcapId)}`
      })
    }
    return list
  }, [curatedMatcapIds, matcapId])

  return (
    <>
      <Choice
        label="MatCap"
        description="Baked sphere lighting applied to every surface"
        options={options}
        layout="dropdown"
        value={matcapId}
        onChange={(id) => useRenderStore.setState({ matcapId: id })}
      />
      <div className="ctl ctl-row ctl-row--action" style={{ minHeight: 'auto', paddingTop: '6px', paddingBottom: '8px', borderTop: 'none' }}>
        <ActionButton
          label={browserOpen ? 'Close MatCap browser' : 'Add more…'}
          icon={Plus}
          title="Browse all MatCaps, preview live on the model, and check which ones appear in the dropdown"
          onTrigger={() => setBrowserOpen(v => !v)}
        />
      </div>
      {browserOpen && (
        <MatcapBrowserWindow
          activeId={matcapId}
          curatedIds={curatedMatcapIds}
          onPreview={(id) => useRenderStore.setState({ matcapId: id })}
          onToggleCurated={toggleCuratedMatcap}
          onClose={() => setBrowserOpen(false)}
        />
      )}
    </>
  )
}

function MatcapBrowserWindow({
  activeId,
  curatedIds,
  onPreview,
  onToggleCurated,
  onClose
}: {
  activeId: number
  curatedIds: number[]
  onPreview: (id: number) => void
  onToggleCurated: (id: number) => void
  onClose: () => void
}) {
  const [entries, setEntries] = useState<MatcapEntry[] | null>(null)
  const [filter, setFilter] = useState<FilterTab>('neutral')
  const [query, setQuery] = useState('')

  useEffect(() => {
    let cancelled = false
    loadMatcapList().then(dict => {
      if (cancelled) return
      const list: MatcapEntry[] = Object.entries(dict)
        .map(([k, hash]) => {
          const id = Number(k)
          return {
            id,
            hash,
            label: getMatcapLabel(id),
            neutral: isNeutralMatcapHash(hash)
          }
        })
        .sort((a, b) => a.id - b.id)
      setEntries(list)
    })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const curatedSet = useMemo(() => new Set(curatedIds), [curatedIds])

  const filtered = useMemo(() => {
    if (!entries) return []
    const q = query.trim().toLowerCase()
    return entries.filter(entry => {
      if (filter === 'neutral' && !entry.neutral) return false
      if (filter === 'curated' && !curatedSet.has(entry.id)) return false
      if (!q) return true
      return (
        String(entry.id).includes(q) ||
        entry.label.toLowerCase().includes(q)
      )
    })
  }, [entries, filter, curatedSet, query])

  const neutralCount = useMemo(
    () => (entries ? entries.filter(e => e.neutral).length : 0),
    [entries]
  )

  return createPortal(
    <div
      role="dialog"
      aria-label="MatCap Library"
      style={{
        position: 'fixed',
        top: '44px',
        right: '14px',
        bottom: '32px',
        width: '310px',
        maxWidth: 'calc(100vw - 28px)',
        zIndex: 9000,
        backgroundColor: 'var(--bg-elevated)',
        border: '1px solid var(--ui-border)',
        borderRadius: '8px',
        boxShadow: '0 12px 32px var(--ui-shadow)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        fontFamily: 'var(--font-ui)',
        color: 'var(--text-primary)'
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: '8px 10px',
          backgroundColor: 'var(--bg-shell)',
          borderBottom: '1px solid var(--ui-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexShrink: 0
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
          <span style={{ fontSize: '12px', fontWeight: 600 }}>MatCap Library</span>
          <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
            Click to preview · Check to keep in dropdown
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close"
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
            padding: '4px',
            display: 'inline-flex',
            alignItems: 'center'
          }}
        >
          <X size={15} />
        </button>
      </div>

      {/* Filter tabs + search */}
      <div
        style={{
          padding: '8px 10px',
          borderBottom: '1px solid var(--ui-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          flexShrink: 0
        }}
      >
        <div style={{ display: 'flex', gap: '4px' }}>
          {([
            { id: 'neutral', label: `Neutral (${neutralCount})` },
            { id: 'curated', label: `Curated (${curatedIds.length})` },
            { id: 'all', label: `All (${entries?.length ?? '…'})` }
          ] as { id: FilterTab; label: string }[]).map(tab => {
            const active = filter === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                style={{
                  flex: 1,
                  padding: '4px 6px',
                  fontSize: '11px',
                  fontWeight: active ? 600 : 400,
                  borderRadius: '4px',
                  border: '1px solid var(--ui-border)',
                  backgroundColor: active ? 'var(--accent-active)' : 'var(--bg-input)',
                  color: active ? 'var(--text-on-accent)' : 'var(--text-secondary)',
                  cursor: 'pointer'
                }}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        <div className="ctl ctl-field">
          <Search size={13} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by # or preset name…"
          />
        </div>
      </div>

      {/* Scrollable list */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '6px' }}>
        {!entries ? (
          <div style={{ padding: '16px', textAlign: 'center', fontSize: '12px', color: 'var(--text-secondary)' }}>
            Loading MatCap list…
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: '16px', textAlign: 'center', fontSize: '12px', color: 'var(--text-secondary)' }}>
            No matching MatCaps.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            {filtered.map(entry => {
              const isPreview = entry.id === activeId
              const isCurated = curatedSet.has(entry.id)
              return (
                <div
                  key={entry.id}
                  onClick={() => onPreview(entry.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '5px 8px',
                    borderRadius: '5px',
                    cursor: 'pointer',
                    backgroundColor: isPreview
                      ? 'color-mix(in srgb, var(--accent-active) 18%, transparent)'
                      : 'transparent',
                    border: isPreview
                      ? '1px solid var(--accent-active)'
                      : '1px solid transparent'
                  }}
                >
                  <img
                    src={getMatcapThumbUrl(entry.hash)}
                    alt={entry.label}
                    width={30}
                    height={30}
                    loading="lazy"
                    style={{
                      width: '30px',
                      height: '30px',
                      borderRadius: '50%',
                      flexShrink: 0,
                      backgroundColor: 'var(--bg-shell)'
                    }}
                  />
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                    <span
                      style={{
                        fontSize: '12px',
                        fontWeight: isPreview ? 600 : 400,
                        color: isPreview ? 'var(--text-strong)' : 'var(--text-primary)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {entry.label}
                    </span>
                    <span style={{ fontSize: '10.5px', color: 'var(--text-secondary)' }}>
                      {isPreview ? 'Active on model' : `#${entry.id}`}
                    </span>
                  </div>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={isCurated}
                    aria-label={isCurated ? `Remove ${entry.label} from curated list` : `Add ${entry.label} to curated list`}
                    title={isCurated ? 'In curated dropdown (click to remove)' : 'Add to curated dropdown'}
                    onClick={(e) => {
                      e.stopPropagation()
                      onToggleCurated(entry.id)
                    }}
                    style={{
                      width: '20px',
                      height: '20px',
                      borderRadius: '4px',
                      border: isCurated
                        ? '1px solid var(--accent-active)'
                        : '1px solid var(--ui-border-input)',
                      backgroundColor: isCurated ? 'var(--accent-active)' : 'var(--bg-input)',
                      color: isCurated ? 'var(--text-on-accent)' : 'transparent',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      flexShrink: 0,
                      padding: 0
                    }}
                  >
                    <Check size={13} />
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}
