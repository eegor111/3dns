import { useMemo } from 'react'
import { useLayoutStore } from '../store/layoutStore'
import { useActiveModules } from '../store/moduleStore'
import type { ModuleStatusBarItem } from '../types/engine'
import { PanelErrorBoundary } from './PanelErrorBoundary'

const byPriority = (a: ModuleStatusBarItem, b: ModuleStatusBarItem) =>
  (a.priority ?? 0) - (b.priority ?? 0) || a.id.localeCompare(b.id)

const renderItem = (item: ModuleStatusBarItem) => (
  <div key={item.id} className="statusbar-item">
    <PanelErrorBoundary panelName={item.id} compact>
      <item.component />
    </PanelErrorBoundary>
  </div>
)

/**
 * Bottom status bar. Shows the `statusBarItems` of active modules.
 * Lower priority sits closer to the outer edge of its side.
 * Subscribes only to the toggle and the module list, so hover/selection never re-render it.
 */
export function StatusBar() {
  const show = useLayoutStore(s => s.showStatusBar)
  const activeModules = useActiveModules()

  const { left, right } = useMemo(() => {
    const items = activeModules.flatMap(m => m.statusBarItems ?? []).sort(byPriority)
    return {
      left: items.filter(i => i.side === 'left'),
      right: items.filter(i => i.side === 'right')
    }
  }, [activeModules])

  if (!show) return null

  return (
    <div className="statusbar">
      <div className="statusbar-side">{left.map(renderItem)}</div>
      {/* row-reverse: the first (lowest priority) item lands at the right edge */}
      <div className="statusbar-side" style={{ flexDirection: 'row-reverse' }}>{right.map(renderItem)}</div>
    </div>
  )
}
