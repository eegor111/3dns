import React, { useMemo, useCallback, useState } from 'react'
import { Activity, AlertCircle, Play, Pause, RotateCcw, Clock, Zap } from 'lucide-react'
import { useStore } from '../../store/useStore'
import { useModuleStore } from '../../store/moduleStore'
import { useSimSnapshot } from '../../store/variableRegistry'
import { getModel, setScenario, getScenario } from '../../store/simulationEngine'
import { windkessel2ElementModel } from './models/windkessel2Element'
import { standUpScenario } from './scenarios/standUp'
import { circadianDayScenario } from './scenarios/circadianDay'

const COLOR_MAP = 'var(--accent-selection)'
const COLOR_HR = 'var(--accent-danger)'
const COLOR_SETPOINT = 'var(--accent-warning)'
const COLOR_SUCCESS = 'var(--accent-success)'
const COLOR_WARNING = 'var(--accent-warning)'

export const DynamicsCanvas: React.FC = () => {
  const currentTime = useStore(s => s.currentTime)
  const transportState = useStore(s => s.transportState)
  const speed = useStore(s => s.speed)
  const play = useStore(s => s.play)
  const pause = useStore(s => s.pause)
  const stop = useStore(s => s.stop)
  const seek = useStore(s => s.seek)
  const setSpeed = useStore(s => s.setSpeed)

  const isCircuitsActive = useModuleStore(s => !!s.activeModules['circuits'])
  const sim = useSimSnapshot()

  // Track active scenario selection ('stand-up' | 'circadian-day')
  const [selectedScenarioId, setSelectedScenarioId] = useState<'stand-up' | 'circadian-day'>('circadian-day')

  const isCircadianMode = selectedScenarioId === 'circadian-day'
  const activeScenario = isCircadianMode ? circadianDayScenario : standUpScenario

  const handleSelectScenario = (mode: 'stand-up' | 'circadian-day') => {
    setSelectedScenarioId(mode)
    const target = mode === 'circadian-day' ? circadianDayScenario : standUpScenario
    setScenario(target)
    stop()
    if (mode === 'circadian-day') {
      setSpeed(3600) // Default to 1 hour/sec time-lapse for 24h
    } else {
      setSpeed(1) // Default to 1x real-time for 15s test
    }
  }

  // Live simulation values (fallback to defaults if before first tick)
  const currentMap = sim['cardio.mean_arterial_pressure'] ?? 92.0
  const currentHr = sim['cardio.heart_rate'] ?? 72.0
  const currentSetpoint = sim['neuro.baroreflex_setpoint'] ?? 92.0

  // Pre-calculate deterministic trajectory of the active scenario for visual trace curve
  // Dynamically re-runs if user toggles the baroreflex extension on/off!
  const trajectory = useMemo(() => {
    const points: { t: number; map: number; hr: number; setpoint: number; sv: number }[] = []
    const totalDuration = activeScenario.duration ?? (isCircadianMode ? 86400.0 : 15.0)

    const baroModel = getModel('model.neuro.baroreflex_sigmoid')
    const circModel = getModel('model.neuro.circadian_modulation')

    let stateKessel = { ...windkessel2ElementModel.initialState }
    let stateBaro = baroModel ? { ...baroModel.initialState } : { sna: 0.20, vna: 0.80 }
    let stateCirc = circModel ? { ...circModel.initialState } : { timeOfDay: 0.0 }

    const kesselParams = {
      compliance: 1.20,
      baseline_resistance: 1.05,
      central_venous_pressure: 4.0,
      resting_hr: 72.0
    }
    const baroParams = {
      gain_coefficient: 0.07,
      centering_point: 92.0,
      response_range: 32.0
    }
    const circParams = {
      mesor: 92.0,
      amplitude: 7.2,
      acrophase: 15.2,
      period: 24.0
    }

    if (isCircadianMode) {
      // 24-hour simulation: step at 60s macro intervals with 0.5s sub-stepping for fast reflex stability
      const macroDt = 120.0 // 720 points across 24h
      const steps = Math.ceil(totalDuration / macroDt)
      const subDt = 0.5
      const subSteps = Math.round(macroDt / subDt)

      // Initialize starting state from scenario
      stateKessel.map = activeScenario.initialVariables?.['cardio.mean_arterial_pressure'] ?? 87.2
      stateKessel.hr = activeScenario.initialVariables?.['cardio.heart_rate'] ?? 68.0

      for (let i = 0; i <= steps; i++) {
        const t = i * macroDt

        // Scenario disturbances
        let sv = 70.0
        if (t >= 28800.0 && t < 28860.0) {
          sv = 45.0 // 08:00 AM Stand Up out of bed
        } else if (t >= 28860.0) {
          sv = 65.0 // Stabilized standing SV
        }

        let setpoint = 92.0
        for (let s = 0; s < subSteps; s++) {
          // Circadian pacemaker step
          if (isCircuitsActive && circModel) {
            const resCirc = circModel.step(stateCirc, subDt, {}, circParams)
            stateCirc = resCirc.nextState
            setpoint = resCirc.outputs['neuro.baroreflex_setpoint'] ?? 92.0
          }

          // Baroreflex step
          let sna = 0.20
          let vna = 0.80
          if (isCircuitsActive && baroModel) {
            const resBaro = baroModel.step(stateBaro, subDt, {
              'cardio.mean_arterial_pressure': stateKessel.map,
              'neuro.baroreflex_setpoint': setpoint
            }, baroParams)
            stateBaro = resBaro.nextState
            sna = resBaro.outputs['neuro.sympathetic_outflow'] ?? 0.20
            vna = resBaro.outputs['neuro.vagal_outflow'] ?? 0.80
          }

          // Windkessel step
          const resKessel = windkessel2ElementModel.step(stateKessel, subDt, {
            'cardio.stroke_volume': sv,
            'neuro.sympathetic_outflow': sna,
            'neuro.vagal_outflow': vna
          }, kesselParams)
          stateKessel = resKessel.nextState
        }

        points.push({
          t,
          map: stateKessel.map,
          hr: stateKessel.hr,
          setpoint,
          sv
        })
      }
    } else {
      // 15-second simulation: step at fine 0.05s resolution
      const dt = 0.05
      const steps = Math.ceil(totalDuration / dt)
      let sv = 70.0

      for (let i = 0; i <= steps; i++) {
        const t = i * dt

        if (t >= 2.0) {
          sv = 45.0
        }

        let sna = 0.20
        let vna = 0.80
        if (isCircuitsActive && baroModel) {
          const resBaro = baroModel.step(stateBaro, dt, {
            'cardio.mean_arterial_pressure': stateKessel.map
          }, baroParams)
          stateBaro = resBaro.nextState
          sna = resBaro.outputs['neuro.sympathetic_outflow'] ?? 0.20
          vna = resBaro.outputs['neuro.vagal_outflow'] ?? 0.80
        }

        const resKessel = windkessel2ElementModel.step(stateKessel, dt, {
          'cardio.stroke_volume': sv,
          'neuro.sympathetic_outflow': sna,
          'neuro.vagal_outflow': vna
        }, kesselParams)
        stateKessel = resKessel.nextState

        points.push({
          t,
          map: stateKessel.map,
          hr: stateKessel.hr,
          setpoint: 92.0,
          sv
        })
      }
    }

    return points
  }, [isCircuitsActive, isCircadianMode, activeScenario])

  // SVG Geometry Dimensions
  const width = 680
  const height = 260
  const padding = useMemo(() => ({ top: 25, right: 30, bottom: 35, left: 55 }), [])
  const plotWidth = width - padding.left - padding.right
  const plotHeight = height - padding.top - padding.bottom

  const maxTime = activeScenario.duration ?? (isCircadianMode ? 86400.0 : 15.0)
  const minVal = 40.0
  const maxVal = 120.0

  const timeToX = useCallback((t: number) => {
    return padding.left + (Math.max(0, Math.min(t, maxTime)) / maxTime) * plotWidth
  }, [padding.left, maxTime, plotWidth])

  const valToY = useCallback((v: number) => {
    return padding.top + plotHeight - ((Math.max(minVal, Math.min(v, maxVal)) - minVal) / (maxVal - minVal)) * plotHeight
  }, [padding.top, plotHeight, minVal, maxVal])

  // Generate SVG path strings
  const mapPath = useMemo(() => {
    return trajectory.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${timeToX(p.t).toFixed(1)} ${valToY(p.map).toFixed(1)}`).join(' ')
  }, [trajectory, timeToX, valToY])

  const hrPath = useMemo(() => {
    return trajectory.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${timeToX(p.t).toFixed(1)} ${valToY(p.hr).toFixed(1)}`).join(' ')
  }, [trajectory, timeToX, valToY])

  const setpointPath = useMemo(() => {
    return trajectory.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${timeToX(p.t).toFixed(1)} ${valToY(p.setpoint).toFixed(1)}`).join(' ')
  }, [trajectory, timeToX, valToY])

  const cursorX = timeToX(currentTime)
  const disturbanceTime = isCircadianMode ? 28800.0 : 2.0
  const disturbanceX = timeToX(disturbanceTime)

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const clickX = e.clientX - rect.left
    const normalized = (clickX - padding.left) / plotWidth
    const targetT = Math.max(0, Math.min(maxTime, normalized * maxTime))
    seek(targetT)
  }

  const formatClockTime = (sec: number) => {
    if (!isCircadianMode) return `${sec.toFixed(1)}s`
    const totalHours = sec / 3600
    const h = Math.floor(totalHours)
    const m = Math.floor((sec % 3600) / 60)
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`
  }

  // Ensure current active scenario in simulation engine matches selection
  React.useEffect(() => {
    const curr = getScenario()
    if (curr?.id !== activeScenario.id) {
      setScenario(activeScenario)
    }
  }, [activeScenario])

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        backgroundColor: 'var(--bg-canvas)',
        color: 'var(--text-primary)',
        padding: '12px 16px',
        boxSizing: 'border-box',
        overflowY: 'auto',
        fontFamily: 'Inter, system-ui, sans-serif'
      }}
    >
      {/* Top Banner with Epistemic Label and Scenario Switcher */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
          marginBottom: '10px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Activity size={18} color="var(--accent-active)" />
          <span style={{ fontWeight: 600, fontSize: '13px', letterSpacing: '0.02em' }}>
            Hemodynamics & Autonomic Dynamics
          </span>

          {/* Scenario Mode Switcher */}
          <div
            style={{
              display: 'inline-flex',
              marginLeft: '12px',
              backgroundColor: 'var(--bg-secondary)',
              border: '1px solid var(--ui-border)',
              borderRadius: '4px',
              padding: '2px'
            }}
          >
            <button
              type="button"
              onClick={() => handleSelectScenario('circadian-day')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '3px 8px',
                fontSize: '11px',
                fontWeight: isCircadianMode ? 600 : 400,
                border: 'none',
                borderRadius: '3px',
                backgroundColor: isCircadianMode ? 'var(--accent-active)' : 'transparent',
                color: isCircadianMode ? 'var(--text-on-accent, #fff)' : 'var(--text-secondary)',
                cursor: 'pointer'
              }}
            >
              <Clock size={12} />
              <span>24h Circadian Day</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectScenario('stand-up')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '3px 8px',
                fontSize: '11px',
                fontWeight: !isCircadianMode ? 600 : 400,
                border: 'none',
                borderRadius: '3px',
                backgroundColor: !isCircadianMode ? 'var(--accent-active)' : 'transparent',
                color: !isCircadianMode ? 'var(--text-on-accent, #fff)' : 'var(--text-secondary)',
                cursor: 'pointer'
              }}
            >
              <Zap size={12} />
              <span>15s Stand Up Test</span>
            </button>
          </div>
        </div>

        {/* Required Banner: "A model, not the body" */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            backgroundColor: 'color-mix(in srgb, var(--accent-warning) 12%, transparent)',
            border: '1px solid var(--accent-warning)',
            padding: '3px 9px',
            borderRadius: '12px',
            fontSize: '11px',
            fontWeight: 600,
            color: 'var(--accent-warning)'
          }}
          title="Simulated mathematical representation (Frank 1899 2-Element Windkessel, Kent et al. 1972 sigmoid, Hermida et al. 2002 24h cosinor). Sourced academic parameters; not live clinical data."
        >
          <AlertCircle size={13} />
          <span>A model, not the body</span>
        </div>
      </div>

      {/* Numerical Telemetry Metrics */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
          gap: '8px',
          marginBottom: '12px'
        }}
      >
        <div style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--ui-border)', borderRadius: '4px', padding: '6px 10px' }}>
          <div style={{ fontSize: '10px', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Mean Art. Pressure</div>
          <div style={{ fontSize: '16px', fontWeight: 700, color: COLOR_MAP }}>
            {currentMap.toFixed(1)} <span style={{ fontSize: '11px', fontWeight: 400 }}>mmHg</span>
          </div>
        </div>

        <div style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--ui-border)', borderRadius: '4px', padding: '6px 10px' }}>
          <div style={{ fontSize: '10px', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Heart Rate</div>
          <div style={{ fontSize: '16px', fontWeight: 700, color: COLOR_HR }}>
            {currentHr.toFixed(0)} <span style={{ fontSize: '11px', fontWeight: 400 }}>bpm</span>
          </div>
        </div>

        <div style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--ui-border)', borderRadius: '4px', padding: '6px 10px' }}>
          <div style={{ fontSize: '10px', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Baroreflex Setpoint (A3)</div>
          <div style={{ fontSize: '16px', fontWeight: 700, color: COLOR_SETPOINT }}>
            {currentSetpoint.toFixed(1)} <span style={{ fontSize: '11px', fontWeight: 400 }}>mmHg</span>
          </div>
        </div>

        <div style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--ui-border)', borderRadius: '4px', padding: '6px 10px' }}>
          <div style={{ fontSize: '10px', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Time of Day</div>
          <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>
            {formatClockTime(currentTime)}
          </div>
        </div>

        <div style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--ui-border)', borderRadius: '4px', padding: '6px 10px' }}>
          <div style={{ fontSize: '10px', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Baroreflex Control</div>
          <div style={{ fontSize: '12px', fontWeight: 600, color: isCircuitsActive ? COLOR_SUCCESS : 'var(--text-muted)', marginTop: '3px' }}>
            {isCircuitsActive ? 'Active (Closed Loop)' : 'Off (Open Loop)'}
          </div>
        </div>
      </div>

      {/* SVG Time-Series Plot */}
      <div style={{ position: 'relative', width: '100%', minHeight: '260px', flex: 1, backgroundColor: 'var(--bg-card)', border: '1px solid var(--ui-border)', borderRadius: '4px', overflow: 'hidden' }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{ width: '100%', height: '100%', cursor: 'crosshair', display: 'block' }}
          onClick={handleSvgClick}
        >
          {/* Grid lines and Y-ticks */}
          {[40, 60, 80, 100, 120].map(val => (
            <g key={val}>
              <line
                x1={padding.left}
                y1={valToY(val)}
                x2={width - padding.right}
                y2={valToY(val)}
                stroke="var(--ui-border)"
                strokeDasharray="2 3"
                strokeWidth={0.7}
              />
              <text
                x={padding.left - 8}
                y={valToY(val) + 3}
                fill="var(--text-secondary)"
                fontSize="9"
                textAnchor="end"
              >
                {val}
              </text>
            </g>
          ))}

          {/* X-ticks (Hours for circadian mode, Seconds for stand-up mode) */}
          {isCircadianMode
            ? [0, 14400, 28800, 43200, 57600, 72000, 86400].map(t => (
                <g key={t}>
                  <line
                    x1={timeToX(t)}
                    y1={padding.top}
                    x2={timeToX(t)}
                    y2={height - padding.bottom}
                    stroke="var(--ui-border)"
                    strokeDasharray="2 3"
                    strokeWidth={0.7}
                  />
                  <text
                    x={timeToX(t)}
                    y={height - padding.bottom + 15}
                    fill="var(--text-secondary)"
                    fontSize="9"
                    textAnchor="middle"
                  >
                    {formatClockTime(t)}
                  </text>
                </g>
              ))
            : [0, 2, 4, 6, 8, 10, 12, 14].map(t => (
                <g key={t}>
                  <line
                    x1={timeToX(t)}
                    y1={padding.top}
                    x2={timeToX(t)}
                    y2={height - padding.bottom}
                    stroke="var(--ui-border)"
                    strokeDasharray="2 3"
                    strokeWidth={0.7}
                  />
                  <text
                    x={timeToX(t)}
                    y={height - padding.bottom + 15}
                    fill="var(--text-secondary)"
                    fontSize="9"
                    textAnchor="middle"
                  >
                    {t}s
                  </text>
                </g>
              ))}

          {/* Stand Up Disturbance Marker */}
          <line
            x1={disturbanceX}
            y1={padding.top}
            x2={disturbanceX}
            y2={height - padding.bottom}
            stroke={COLOR_WARNING}
            strokeWidth={1.5}
            strokeDasharray="4 3"
          />
          <text
            x={disturbanceX + 5}
            y={padding.top + 12}
            fill={COLOR_WARNING}
            fontSize="9"
            fontWeight={600}
          >
            {isCircadianMode ? '08:00 Stand Up' : 'Stand Up (t = 2.0s)'}
          </text>

          {/* Baroreflex Setpoint Trace Curve (Dashed Amber) */}
          <path
            d={setpointPath}
            fill="none"
            stroke={COLOR_SETPOINT}
            strokeWidth={1.8}
            strokeDasharray="4 3"
          />

          {/* MAP Trace Curve (Solid Cyan) */}
          <path
            d={mapPath}
            fill="none"
            stroke={COLOR_MAP}
            strokeWidth={2.2}
            strokeLinecap="round"
          />

          {/* HR Trace Curve (Solid Red) */}
          <path
            d={hrPath}
            fill="none"
            stroke={COLOR_HR}
            strokeWidth={1.8}
            strokeLinecap="round"
          />

          {/* Current Playback Scrubber Bar */}
          <line
            x1={cursorX}
            y1={padding.top - 4}
            x2={cursorX}
            y2={height - padding.bottom + 4}
            stroke="var(--text-primary)"
            strokeWidth={1.8}
          />
          <circle
            cx={cursorX}
            cy={valToY(currentMap)}
            r={4}
            fill={COLOR_MAP}
            stroke="var(--text-primary)"
            strokeWidth={1.5}
          />
          <circle
            cx={cursorX}
            cy={valToY(currentHr)}
            r={3.5}
            fill={COLOR_HR}
            stroke="var(--text-primary)"
            strokeWidth={1.5}
          />
        </svg>
      </div>

      {/* Legend & Quick Playback Controls */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: '10px',
          fontSize: '11px',
          color: 'var(--text-secondary)'
        }}
      >
        <div style={{ display: 'flex', gap: '14px', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ width: '12px', height: '3px', backgroundColor: COLOR_MAP, display: 'inline-block' }} />
            <span>MAP (mmHg)</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ width: '12px', height: '3px', backgroundColor: COLOR_HR, display: 'inline-block' }} />
            <span>Heart Rate (bpm)</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ width: '12px', height: '2px', borderTop: `2px dashed ${COLOR_SETPOINT}`, display: 'inline-block' }} />
            <span>Setpoint A3</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ width: '10px', height: '1px', borderTop: `1px dashed ${COLOR_WARNING}`, display: 'inline-block' }} />
            <span>Orthostasis Event</span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {isCircadianMode && (
            <button
              onClick={() => {
                setSpeed(3600)
                play()
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                padding: '3px 8px',
                fontSize: '11px',
                backgroundColor: speed === 3600 && transportState === 'playing' ? 'var(--accent-active)' : 'var(--bg-input)',
                color: speed === 3600 && transportState === 'playing' ? 'var(--text-on-accent, #fff)' : 'var(--text-primary)',
                border: '1px solid var(--ui-border)',
                borderRadius: '3px',
                cursor: 'pointer'
              }}
              title="Play 24 hours at 3600x time-lapse (1 hour per second)"
            >
              <Zap size={12} />
              <span>3600× Time-lapse</span>
            </button>
          )}

          <button
            onClick={() => {
              if (transportState === 'playing') pause()
              else play()
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              padding: '3px 8px',
              fontSize: '11px',
              backgroundColor: 'var(--bg-input)',
              color: 'var(--text-primary)',
              border: '1px solid var(--ui-border)',
              borderRadius: '3px',
              cursor: 'pointer'
            }}
          >
            {transportState === 'playing' ? <Pause size={12} /> : <Play size={12} />}
            <span>{transportState === 'playing' ? 'Pause' : 'Play'}</span>
          </button>

          <button
            onClick={() => stop()}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              padding: '3px 8px',
              fontSize: '11px',
              backgroundColor: 'var(--bg-input)',
              color: 'var(--text-primary)',
              border: '1px solid var(--ui-border)',
              borderRadius: '3px',
              cursor: 'pointer'
            }}
            title="Rewind to start"
          >
            <RotateCcw size={12} />
            <span>Reset</span>
          </button>
        </div>
      </div>
    </div>
  )
}
