import { useEffect } from 'react'
import { GitBranch, CheckCircle2, AlertTriangle } from 'lucide-react'
import { useTextbookStore } from './textbookStore'
import { useLayoutStore } from '../../store/layoutStore'
import { Note } from '../../components/controls'

export const TextbookPanel = () => {
  const load = useTextbookStore(s => s.load)
  const status = useTextbookStore(s => s.status)
  const bundle = useTextbookStore(s => s.bundle)
  const activePassageId = useTextbookStore(s => s.activePassageId)
  const selectPassage = useTextbookStore(s => s.selectPassage)
  const openDestination = useLayoutStore(s => s.openDestination)

  useEffect(() => {
    load()
  }, [load])

  if (status === 'loading' || status === 'idle') {
    return <Note>Loading textbook…</Note>
  }

  if (status === 'error' || !bundle) {
    return <Note>Textbook unavailable.</Note>
  }

  const handleOpenReader = (passageId?: string) => {
    if (passageId) selectPassage(passageId, true)
    openDestination('textbook-reader')
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '6px 8px', backgroundColor: 'var(--bg-header)', borderBottom: '1px solid var(--ui-border)' }}>
        <h3 style={{ margin: 0, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--text-secondary)' }}>
          Textbook
        </h3>
      </div>

      <div style={{ padding: '10px 12px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {/* Source Overview */}
        <div style={{ padding: '8px 10px', backgroundColor: 'var(--bg-shell)', border: '1px solid var(--ui-border)', borderRadius: '4px' }}>
          <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>
            OpenStax {bundle.title}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
            Section {bundle.section}: {bundle.sectionTitle}
          </div>
          <div style={{ marginTop: '6px' }}>
            <button
              type="button"
              onClick={() => handleOpenReader()}
              style={{
                background: 'var(--accent-active)',
                color: 'var(--text-on-accent)',
                border: 'none',
                borderRadius: '3px',
                fontSize: '11px',
                padding: '3px 8px',
                cursor: 'pointer'
              }}
            >
              Open Reader Canvas &rarr;
            </button>
          </div>
        </div>

        {/* Sections TOC */}
        <div>
          <div style={{ fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-secondary)', marginBottom: '6px' }}>
            Passages ({bundle.passages.length})
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {bundle.passages.map(p => {
              const isSelected = activePassageId === p.id
              const isFlagged = p.crossCheck.status === 'flagged' || p.crossCheck.status === 'disagreement'

              return (
                <div
                  key={p.id}
                  onClick={() => handleOpenReader(p.id)}
                  style={{
                    padding: '6px 8px',
                    borderRadius: '4px',
                    backgroundColor: isSelected ? 'var(--bg-hover)' : 'transparent',
                    border: isSelected ? '1px solid var(--accent-active)' : '1px solid transparent',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}
                  onMouseEnter={(e) => {
                    if (!isSelected) e.currentTarget.style.backgroundColor = 'var(--bg-hover)'
                  }}
                  onMouseLeave={(e) => {
                    if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent'
                  }}
                >
                  <div style={{ fontSize: '11.5px', color: isSelected ? 'var(--accent-active)' : 'var(--text-primary)' }}>
                    §{bundle.section}.{p.sectionIndex} {p.heading}
                  </div>
                  {isFlagged ? (
                    <AlertTriangle size={11} color="var(--accent-alert)" />
                  ) : (
                    <CheckCircle2 size={11} color="var(--accent-success)" />
                  )}
                </div>
              )
            })}
          </div>
        </div>

        {/* Reflex Arcs */}
        <div>
          <div style={{ fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-secondary)', marginBottom: '6px' }}>
            Reflex Arcs ({bundle.reflexArcs.length})
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {bundle.reflexArcs.map(arc => (
              <div
                key={arc.id}
                onClick={() => {
                  useTextbookStore.getState().selectReflexArc(arc.id)
                  openDestination('textbook-reader')
                }}
                style={{
                  padding: '6px 8px',
                  borderRadius: '4px',
                  border: '1px solid var(--ui-border)',
                  backgroundColor: 'var(--bg-input)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '11.5px'
                }}
              >
                <GitBranch size={12} color="var(--accent-active)" />
                <span>{arc.name}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
