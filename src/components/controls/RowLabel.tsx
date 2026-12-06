import type { IconComponent } from '../../types/engine'

/** Left side of every control row: optional icon, title, optional one-line description */
export function RowLabel({ label, description, icon: Icon, htmlFor, aside }: {
  label: string
  /** Short muted note on the title line, e.g. a GPU cost ('Low') */
  aside?: string
  description?: string
  icon?: IconComponent
  /** Links the title to a form element, so clicking the label focuses it */
  htmlFor?: string
}) {
  return (
    <span className="ctl-label">
      {Icon && <Icon size={16} />}
      <span className="ctl-label-text">
        <span className="ctl-label-head">
          {htmlFor
            ? <label className="ctl-label-title" htmlFor={htmlFor}>{label}</label>
            : <span className="ctl-label-title">{label}</span>}
          {aside && <span className="ctl-section-aside">{aside}</span>}
        </span>
        {description && <span className="ctl-desc">{description}</span>}
      </span>
    </span>
  )
}
