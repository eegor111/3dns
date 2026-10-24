import React from 'react'
import { TriangleAlert } from 'lucide-react'

interface Props {
  panelName: string
  /** Tiny fallback (an icon, error on hover) for small slots like the status bar */
  compact?: boolean
  children: React.ReactNode
}

interface State {
  error: Error | null
}

/**
 * Catches a crash inside one contributed piece of UI (panel, status bar item, ...)
 * so the rest of the shell keeps working. Retry re-mounts the children.
 */
export class PanelErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error(`Error in panel [${this.props.panelName}]:`, error, info)
  }

  retry = () => this.setState({ error: null })

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    if (this.props.compact) {
      return (
        <button
          type="button"
          onClick={this.retry}
          title={`${this.props.panelName}: ${error.message || 'An error occurred.'} (click to retry)`}
          style={{ display: 'flex', alignItems: 'center', background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--accent-danger)' }}
        >
          <TriangleAlert size={12} />
        </button>
      )
    }

    return (
      <div style={{ padding: '15px', color: 'var(--text-secondary)' }}>
        <h4 style={{ color: 'var(--accent-danger)', margin: '0 0 8px 0' }}>Panel Error ({this.props.panelName})</h4>
        <p style={{ fontSize: '12px' }}>{error.message || 'An error occurred.'}</p>
        <button
          onClick={this.retry}
          style={{
            marginTop: '10px',
            padding: '4px 10px',
            fontSize: '11px',
            background: 'transparent',
            border: '1px solid var(--ui-border)',
            color: 'var(--text-primary)',
            borderRadius: '4px',
            cursor: 'pointer'
          }}
        >
          Retry
        </button>
      </div>
    )
  }
}
