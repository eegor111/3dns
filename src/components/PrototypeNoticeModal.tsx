import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertCircle, Check, Copy, ExternalLink, X } from 'lucide-react'
import { useLayoutStore } from '../store/layoutStore'
import { usePersistedState } from '../store/uiStateStore'
import './PrototypeNoticeModal.css'

const DISMISSED_KEY = 'core:prototypeNoticeDismissed'
const REPO_URL = 'https://github.com/eegor111/3dns'
const CONTACT_EMAIL = '3dnervoussystem@gmail.com'

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Early-prototype notice modal.
 * Shown on every open unless the user checks "Don't show again" (persisted in uiStateStore).
 * Always reopenable from the status bar or Docs.
 */
export function PrototypeNoticeModal() {
  const [neverShowAgain, setNeverShowAgain] = usePersistedState<boolean>(DISMISSED_KEY, false)
  const [closedThisVisit, setClosedThisVisit] = useState(false)
  const [dontShowChecked, setDontShowChecked] = useState(neverShowAgain)
  const [copied, setCopied] = useState(false)
  const reopened = useLayoutStore(s => s.prototypeNoticeOpen)
  const closePrototypeNotice = useLayoutStore(s => s.closePrototypeNotice)

  const isOpen = reopened || (!neverShowAgain && !closedThisVisit)
  const dialogRef = useRef<HTMLDivElement>(null)
  const dismissBtnRef = useRef<HTMLButtonElement>(null)
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
    }
  }, [])

  const handleCopyEmail = useCallback(() => {
    const markCopied = () => {
      setCopied(true)
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false)
        copyTimerRef.current = null
      }, 2000)
    }

    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(CONTACT_EMAIL).then(markCopied).catch(() => {})
    }
  }, [])

  const handleClose = useCallback(() => {
    setNeverShowAgain(dontShowChecked)
    setClosedThisVisit(true)
    closePrototypeNotice()
  }, [dontShowChecked, setNeverShowAgain, closePrototypeNotice])

  // Focus management, focus trap, and Escape handling while open
  useEffect(() => {
    if (!isOpen) return

    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    dismissBtnRef.current?.focus()

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        handleClose()
        return
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter(el => el.offsetParent !== null)

        if (focusable.length === 0) {
          e.preventDefault()
          return
        }

        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (e.shiftKey) {
          if (document.activeElement === first || !dialogRef.current.contains(document.activeElement)) {
            e.preventDefault()
            last.focus()
          }
        } else if (document.activeElement === last || !dialogRef.current.contains(document.activeElement)) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    // Capture phase so Esc closes only this modal even when Docs is open behind it
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      previousFocus?.focus()
    }
  }, [isOpen, handleClose])

  if (!isOpen) return null

  return createPortal(
    <div className="prototype-notice-backdrop" onClick={handleClose}>
      <div
        ref={dialogRef}
        className="prototype-notice-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="prototype-notice-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="prototype-notice-header">
          <h2 id="prototype-notice-title" className="prototype-notice-title">
            <AlertCircle size={15} className="prototype-notice-title-icon" aria-hidden="true" />
            <span>Early Prototype</span>
          </h2>
          <button
            type="button"
            className="prototype-notice-close"
            aria-label="Close notice"
            onClick={handleClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="prototype-notice-body">
          <p>
            3DNS is an early prototype under active development. It contains many known
            inaccuracies and gaps, and is <strong>not for clinical, diagnostic, or study use</strong>.
          </p>
          <p>
            It is currently shared with a small group — please do not pass it on to a wider
            audience. Experts who want to review or advise are welcome.
          </p>
          <p className="prototype-notice-muted">
            Free and open, permanently. Source code and issue tracker:{' '}
            <a
              className="prototype-notice-link"
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>github.com/eegor111/3dns</span>
              <ExternalLink size={11} aria-hidden="true" />
            </a>
          </p>
          <p className="prototype-notice-muted">
            For questions, feedback, or licensing, attribution, and takedown issues, use the
            contact button below.
          </p>
          <label className="prototype-notice-checkbox">
            <input
              type="checkbox"
              checked={dontShowChecked}
              onChange={(e) => setDontShowChecked(e.target.checked)}
            />
            <span>Don&apos;t show again</span>
          </label>
        </div>

        <div className="prototype-notice-footer">
          <button
            type="button"
            className="prototype-notice-btn prototype-notice-btn-secondary"
            onClick={handleCopyEmail}
            title="Copy contact email to clipboard"
          >
            {copied ? (
              <>
                <Check size={13} aria-hidden="true" />
                <span>Copied {CONTACT_EMAIL}</span>
              </>
            ) : (
              <>
                <Copy size={13} aria-hidden="true" />
                <span>{CONTACT_EMAIL}</span>
              </>
            )}
          </button>
          <button
            ref={dismissBtnRef}
            type="button"
            className="prototype-notice-btn prototype-notice-btn-primary"
            onClick={handleClose}
          >
            I understand
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
