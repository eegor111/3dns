import type { ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import './page.css'

/**
 * Full-window page: a navigation column on the left, a centred reading column on the right.
 * Shared by Settings and Docs so spacing rules live in one place: content never starts at the
 * window's top edge, and the reading column keeps a comfortable width.
 *
 * Navigation has levels (Docs → one extension's pages). Each level has its own title and back
 * action; changing `nav.levelKey` slides the new level in.
 */

export interface PageNavItem {
  id: string
  label: string
  active?: boolean
  onClick: () => void
}

export interface PageNavGroup {
  /** Small heading above the group; omit for none */
  heading?: string
  items: PageNavItem[]
}

export interface PageNav {
  /** Changes whenever the level changes (e.g. 'root', 'bundle:yeo'), which replays the slide-in */
  levelKey: string
  /** 'forward' slides in from the right (going deeper), 'back' from the left */
  direction?: 'forward' | 'back'
  title: string
  onBack: () => void
  backLabel?: string
  groups: PageNavGroup[]
}

interface PageShellProps {
  nav: PageNav
  heading: string
  intro?: ReactNode
  children: ReactNode
  ariaLabel: string
}

export function PageShell({ nav, heading, intro, children, ariaLabel }: PageShellProps) {
  return (
    <div className="page-root" role="dialog" aria-modal="true" aria-label={ariaLabel}>
      <nav className="page-nav">
        <div key={nav.levelKey} className="page-nav-level" data-direction={nav.direction ?? 'forward'}>
          <button type="button" className="page-nav-back" onClick={nav.onBack} title={nav.backLabel ?? 'Back'}>
            <ArrowLeft size={18} />
            <span className="page-nav-title">{nav.title}</span>
          </button>
          {nav.groups.map((group, i) => (
            <div key={group.heading ?? i} className="page-nav-group">
              {group.heading && <div className="page-nav-heading">{group.heading}</div>}
              {group.items.map(item => (
                <button
                  key={item.id}
                  type="button"
                  className="page-nav-item"
                  data-on={item.active || undefined}
                  onClick={item.onClick}
                >
                  {item.label}
                </button>
              ))}
            </div>
          ))}
        </div>
      </nav>
      <main className="page-main">
        <div className="page-column">
          <h1 className="page-heading">{heading}</h1>
          {intro && <div className="page-intro">{intro}</div>}
          <div className="page-body">{children}</div>
        </div>
      </main>
    </div>
  )
}

/** A card on a page: optional accent-coloured title, then content. */
export function PageCard({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="page-card">
      {title && <h2 className="page-card-title">{title}</h2>}
      {children}
    </section>
  )
}
