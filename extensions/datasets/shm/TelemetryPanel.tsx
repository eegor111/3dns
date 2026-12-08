import { useEffect, useRef, useState } from 'react'
import { getSimValue, subscribeToTick } from '@core/store'
import { Telemetry } from '@core/ui'
import { SHM_VARIABLES } from './shmModel'

/** Seconds of model time shown in each rolling graph */
const WINDOW_S = 10

/** What the bottom panel shows, in order, with a fixed scale so the traces don't jump around */
const ROWS: { id: string; display: [number, number]; format: (v: number) => string; unit: string }[] = [
  { id: 'cardio.arterial_pressure', display: [40, 200], format: (v) => v.toFixed(0), unit: 'mmHg' },
  { id: 'cardio.heart_rate', display: [30, 130], format: (v) => v.toFixed(0), unit: 'beats/min' },
  { id: 'nerve.baroreceptor_activity', display: [0, 110], format: (v) => v.toFixed(0), unit: '' },
  { id: 'nerve.sympathetic_activity', display: [0, 80], format: (v) => v.toFixed(0), unit: '' },
  { id: 'nerve.vagal_activity', display: [0, 170], format: (v) => v.toFixed(0), unit: '' },
  { id: 'resp.breathing', display: [-0.1, 1.1], format: (v) => (v > 0.5 ? 'in' : 'out'), unit: '' }
]

interface Sample {
  time: number
  values: number[]
}

/** Theme colour from a CSS variable, so the graph follows the app theme */
function themeColor(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

function drawTrace(canvas: HTMLCanvasElement, row: number, samples: Sample[], now: number) {
  const ratio = window.devicePixelRatio || 1
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  if (width === 0 || height === 0) return
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, width, height)

  const { id, display } = ROWS[row]
  const [lo, hi] = display
  const y = (v: number) => height - ((Math.min(Math.max(v, lo), hi) - lo) / (hi - lo)) * height
  const x = (t: number) => ((t - (now - WINDOW_S)) / WINDOW_S) * width

  // Normal range as a faint band
  const variable = SHM_VARIABLES.find((v) => v.id === id)
  if (variable && id !== 'resp.breathing') {
    ctx.globalAlpha = 0.3
    ctx.fillStyle = themeColor('--ui-border', 'gray')
    ctx.fillRect(0, y(variable.normalRange[1]), width, y(variable.normalRange[0]) - y(variable.normalRange[1]))
    ctx.globalAlpha = 1
  }

  if (samples.length < 2) return
  ctx.strokeStyle = themeColor('--accent-active', 'orange')
  ctx.lineWidth = 1.5
  ctx.lineJoin = 'round'
  ctx.beginPath()
  samples.forEach((s, i) => {
    if (i === 0) ctx.moveTo(x(s.time), y(s.values[row]))
    else ctx.lineTo(x(s.time), y(s.values[row]))
  })
  ctx.stroke()
}

/** Highest and lowest pressure over the last couple of seconds: the familiar "120/80" */
function systolicDiastolic(samples: Sample[], now: number): string | null {
  const recent = samples.filter((s) => s.time >= now - 2)
  if (recent.length < 5) return null
  const p = recent.map((s) => s.values[0])
  return `${Math.max(...p).toFixed(0)}/${Math.min(...p).toFixed(0)}`
}

/**
 * Bottom panel: rolling graphs, sampled on every simulation tick (not just the ~10 Hz UI snapshot),
 * so the pressure wave of each heartbeat is visible. Optional: the 3D bindings work without it.
 */
export function TelemetryPanel() {
  const samplesRef = useRef<Sample[]>([])
  const nowRef = useRef(0)
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([])
  const [readout, setReadout] = useState<{ values: number[]; bp: string | null }>({ values: [], bp: null })

  // Collect one sample per simulation tick
  useEffect(() => {
    return subscribeToTick((_dt, time) => {
      const samples = samplesRef.current
      // Stop or seek moved time back: start fresh traces
      if (time < nowRef.current) samples.length = 0
      nowRef.current = time
      samples.push({ time, values: ROWS.map((r) => getSimValue(r.id) ?? 0) })
      while (samples.length > 0 && samples[0].time < time - WINDOW_S) samples.shift()
    })
  }, [])

  // Redraw every frame; update the numbers a few times a second
  useEffect(() => {
    let frame = 0
    let lastReadout = 0
    const loop = (wall: number) => {
      const samples = samplesRef.current
      const now = nowRef.current
      ROWS.forEach((_, i) => {
        const canvas = canvasRefs.current[i]
        if (canvas) drawTrace(canvas, i, samples, now)
      })
      if (wall - lastReadout > 250) {
        lastReadout = wall
        const last = samples[samples.length - 1]
        setReadout({ values: last ? last.values : [], bp: systolicDiastolic(samples, now) })
      }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [])

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(240px, 340px) 1fr', gap: '2px 12px', padding: '6px 12px' }}>
      {ROWS.map((row, i) => {
        const variable = SHM_VARIABLES.find((v) => v.id === row.id)
        const value = readout.values[i]
        const shown = i === 0 ? readout.bp : value === undefined ? null : row.format(value)
        const inRange =
          value === undefined || !variable || row.id === 'resp.breathing' || i === 0
            ? true
            : value >= variable.normalRange[0] && value <= variable.normalRange[1]
        return (
          <div key={row.id} style={{ display: 'contents' }}>
            <Telemetry
              label={variable?.label ?? row.id}
              value={shown ?? '—'}
              unit={row.unit}
              status={inRange ? 'ok' : 'warn'}
              title={variable && row.id !== 'resp.breathing' ? `Resting range ${variable.normalRange[0]}–${variable.normalRange[1]}` : undefined}
            />
            <canvas
              ref={(el) => {
                canvasRefs.current[i] = el
              }}
              style={{ width: '100%', height: 30 }}
            />
          </div>
        )
      })}
    </div>
  )
}
