import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useLayoutStore } from '../../store/layoutStore'
import { useDocsStore } from '../docs/docsStore'
import { MonumentFields } from '../docs/DocsPage'
import type { ExtensionManifest } from '../../types/engine'

/**
 * Quick "what am I looking at?" for an Inspector card's extension, without leaving the app.
 * Shows the extension's one-line description, then its dataset monument from the docs index
 * (bundle name = extension id) when one is written, plus a link to the full docs.
 * Closes on X, Esc, or a click outside.
 */
export function ExtensionInfoModal({ extension, onClose }: { extension: ExtensionManifest; onClose: () => void }) {
  const status = useDocsStore(s => s.status)
  const bundles = useDocsStore(s => s.bundles)
  const loadIndex = useDocsStore(s => s.loadIndex)
  const openDocs = useLayoutStore(s => s.openDocs)
  const bundle = bundles.find(b => b.bundle === extension.id)
  const Icon = extension.icon
  const title = bundle?.title ?? extension.name ?? extension.id

  useEffect(() => { loadIndex() }, [loadIndex])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return createPortal(
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 10000, padding: '16px',
        backgroundColor: 'var(--ui-backdrop, rgba(0, 0, 0, 0.6))',
        display: 'flex', alignItems: 'center', justifyContent: 'center'
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`About ${title}`}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: '560px', maxHeight: '80vh',
          backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--ui-border)',
          borderRadius: '8px', boxShadow: '0 12px 32px var(--ui-shadow)',
          display: 'flex', flexDirection: 'column', overflow: 'hidden'
        }}
      >
        <div
          style={{
            padding: '12px 16px', borderBottom: '1px solid var(--ui-border)', backgroundColor: 'var(--bg-shell)',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
            {Icon && <Icon size={14} />}
            <span>{title}</span>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', display: 'inline-flex', padding: 2 }}
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ padding: '16px', overflowY: 'auto', fontSize: '13px', lineHeight: 1.5 }}>
          {extension.description && <p style={{ marginTop: 0 }}>{extension.description}</p>}
          {status === 'loading' && <p className="page-muted">Loading…</p>}
          {bundle?.monument && <MonumentFields monument={bundle.monument} />}
          {bundle && (
            <button
              type="button"
              onClick={() => { onClose(); openDocs(`bundle/${bundle.bundle}/overview`) }}
              style={{
                marginTop: '16px', background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                fontSize: '12px', color: 'var(--text-interactive)'
              }}
            >
              Full docs &rarr;
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
