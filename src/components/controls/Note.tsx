import type { ReactNode } from 'react'
import './controls.css'

export interface NoteProps {
  /** Optional lead-in line, shown in the regular text color */
  title?: string
  children: ReactNode
}

/** Explanatory text inside a section (hints, descriptions, citations) */
export function Note({ title, children }: NoteProps) {
  return (
    <div className="ctl ctl-note">
      {title && <span className="ctl-note-title">{title}</span>}
      {children}
    </div>
  )
}
