/**
 * Dev-only main-thread timing probe (temporary diagnostics).
 *
 * - Labelled spans: code wraps suspected heavy work with perfSync / perfRecord.
 * - Long tasks: the browser reports every main-thread block over 50 ms, even ones nobody wrapped.
 * - Each long task is matched to the spans that overlap it, so a freeze gets a likely cause.
 * - The report is written to .temp/perf.log by the Vite dev server, overwritten on every page load.
 *
 * In production builds every function here is a no-op.
 */

type Span = { label: string; start: number; end: number }
type Mark = { label: string; at: number }

const ENABLED = import.meta.env.DEV
const spans: Span[] = []
const marks: Mark[] = []
const longTasks: { start: number; dur: number }[] = []
let installed = false
let flushTimer: ReturnType<typeof setTimeout> | null = null

const ms = (n: number) => `${n.toFixed(0)} ms`
const sec = (n: number) => `${(n / 1000).toFixed(2)} s`

/** Record a finished span (start from performance.now()) */
export function perfRecord(label: string, start: number, end = performance.now()): void {
  if (!ENABLED) return
  spans.push({ label, start, end })
  scheduleFlush()
}

/** Time a synchronous function */
export function perfSync<T>(label: string, fn: () => T): T {
  if (!ENABLED) return fn()
  const t = performance.now()
  try {
    return fn()
  } finally {
    perfRecord(label, t)
  }
}

/** A point-in-time event (e.g. "user selected X"), shown in the timeline */
export function perfMark(label: string): void {
  if (!ENABLED) return
  marks.push({ label, at: performance.now() })
  scheduleFlush()
}

function overlapping(start: number, end: number): string {
  const byLabel = new Map<string, { n: number; total: number }>()
  for (const s of spans) {
    const o = Math.min(end, s.end) - Math.max(start, s.start)
    if (o <= 0 && !(s.start >= start && s.start <= end)) continue
    const e = byLabel.get(s.label) ?? { n: 0, total: 0 }
    e.n++
    e.total += Math.max(o, 0)
    byLabel.set(s.label, e)
  }
  if (byLabel.size === 0) return '(nothing labelled - unknown)'
  return [...byLabel.entries()]
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 5)
    .map(([l, e]) => `${l}${e.n > 1 ? ` x${e.n}` : ''} ${ms(e.total)}`)
    .join(' | ')
}

/** Plain-text report: timeline of freezes and marks, then totals per label */
export function perfReport(): string {
  const lines: string[] = []
  lines.push(`3DNS perf log - ${new Date().toISOString()}`)
  lines.push(`Times are seconds since page load. Freeze = main thread blocked > 50 ms.`)
  const totalFrozen = longTasks.reduce((a, t) => a + t.dur, 0)
  lines.push(`Total frozen: ${ms(totalFrozen)} in ${longTasks.length} freezes`)
  lines.push('')
  lines.push('== Timeline ==')
  const events = [
    ...longTasks.map(t => ({ at: t.start, text: `FREEZE ${ms(t.dur).padStart(7)}  <- ${overlapping(t.start, t.start + t.dur)}` })),
    ...marks.map(m => ({ at: m.at, text: `>> ${m.label}` }))
  ].sort((a, b) => a.at - b.at)
  for (const e of events) lines.push(`${sec(e.at).padStart(8)}  ${e.text}`)
  lines.push('')
  lines.push('== Totals per label (>= 5 ms) ==')
  const totals = new Map<string, { n: number; total: number; max: number; first: number }>()
  for (const s of spans) {
    const d = s.end - s.start
    const e = totals.get(s.label) ?? { n: 0, total: 0, max: 0, first: s.start }
    e.n++
    e.total += d
    e.max = Math.max(e.max, d)
    totals.set(s.label, e)
  }
  for (const [label, e] of [...totals.entries()].filter(([, e]) => e.total >= 5).sort((a, b) => b[1].total - a[1].total)) {
    lines.push(`${ms(e.total).padStart(8)} total  ${ms(e.max).padStart(7)} max  x${String(e.n).padEnd(4)} first@${sec(e.first)}  ${label}`)
  }
  return lines.join('\n') + '\n'
}

function scheduleFlush() {
  if (flushTimer) return
  flushTimer = setTimeout(() => {
    flushTimer = null
    void fetch('/api/perf-log', { method: 'POST', body: perfReport() }).catch(() => {})
  }, 1000)
}

/** Call once at boot (dev only): long-task observer, JSON.parse timing, window.__perf() */
export function installPerfProbe(): void {
  if (!ENABLED || installed) return
  installed = true

  try {
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) longTasks.push({ start: e.startTime, dur: e.duration })
      scheduleFlush()
    }).observe({ type: 'longtask', buffered: true })
  } catch {
    console.warn('[perf] Long-task observer not supported in this browser')
  }

  // Time JSON parsing of every fetched file, separately from the download
  const origJson = Response.prototype.json
  Response.prototype.json = async function (this: Response) {
    const text = await this.text()
    const name = this.url.split('/').slice(-2).join('/').split('?')[0]
    return perfSync(`JSON.parse ${name} (${(text.length / 1e6).toFixed(1)} MB)`, () => JSON.parse(text))
  }
  void origJson

  ;(window as unknown as { __perf: () => void }).__perf = () => console.log(perfReport())
  perfMark('perf probe installed')
  console.info('[perf] Probe on. Report is written to .temp/perf.log (or run __perf() here).')
}
