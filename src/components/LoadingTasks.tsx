import { useTaskRegistry } from '../store/taskRegistry'

/**
 * Small card listing running background tasks (see store/taskRegistry.ts).
 * Never blocks input: the app stays usable while it shows.
 */
export function LoadingTasks() {
  const tasks = useTaskRegistry(s => s.tasks)
  const list = Object.values(tasks)
  if (list.length === 0) return null

  return (
    <div className="loading-tasks" role="status" aria-live="polite">
      <div className="loading-tasks-title">Loading</div>
      {list.map(t => {
        const hasTotal = t.total !== undefined && t.total > 0
        const pct = hasTotal ? Math.min(100, Math.round(((t.done ?? 0) / t.total!) * 100)) : null
        return (
          <div key={t.id} className="loading-task">
            <div className="loading-task-row">
              <span className="loading-task-label">{t.label}</span>
              {hasTotal && <span className="loading-task-count">{t.done ?? 0}/{t.total} · {pct}%</span>}
            </div>
            <div className="loading-task-track">
              {pct !== null
                ? <div className="loading-task-fill" style={{ width: `${pct}%` }} />
                : <div className="loading-task-fill loading-task-busy" />}
            </div>
            {t.detail && <div className="loading-task-detail" title={t.detail}>{t.detail}</div>}
          </div>
        )
      })}
    </div>
  )
}
