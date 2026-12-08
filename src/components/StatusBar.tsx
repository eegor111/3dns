import { useMemo } from 'react'
import { Info } from 'lucide-react'
import { useLayoutStore } from '../store/layoutStore'
import { useActiveExtensions } from '../store/extensionStore'
import type { ExtensionStatusBarItem } from '../types/engine'
import { PanelErrorBoundary } from './PanelErrorBoundary'

const byPriority = (a: ExtensionStatusBarItem, b: ExtensionStatusBarItem) =>
  (a.priority ?? 0) - (b.priority ?? 0) || a.id.localeCompare(b.id)

const renderItem = (item: ExtensionStatusBarItem) => (
  <div key={item.id} className="statusbar-item">
    <PanelErrorBoundary panelName={item.id} compact>
      <item.component />
    </PanelErrorBoundary>
  </div>
)

/**
 * Bottom status bar. Shows the `statusBarItems` of active extensions.
 * Lower priority sits closer to the outer edge of its side.
 * Subscribes only to the toggle and the extension list, so hover/selection never re-render it.
 */
export function StatusBar() {
  const show = useLayoutStore(s => s.showStatusBar)
  const openPrototypeNotice = useLayoutStore(s => s.openPrototypeNotice)
  const activeExtensions = useActiveExtensions()

  const { left, right } = useMemo(() => {
    const items = activeExtensions.flatMap(ext => ext.statusBarItems ?? []).sort(byPriority)
    return {
      left: items.filter(i => i.side === 'left'),
      right: items.filter(i => i.side === 'right')
    }
  }, [activeExtensions])

  if (!show) return null

  return (
    <div className="statusbar">
      <div className="statusbar-side">
        <div className="statusbar-item">
          <button
            type="button"
            className="statusbar-notice-btn"
            onClick={openPrototypeNotice}
            title="About this prototype"
          >
            <Info size={12} aria-hidden="true" />
            <span>Early prototype</span>
          </button>
        </div>
        {left.map(renderItem)}
      </div>
      {/* row-reverse: the first (lowest priority) item lands at the right edge */}
      <div className="statusbar-side" style={{ flexDirection: 'row-reverse' }}>{right.map(renderItem)}</div>
    </div>
  )
}
