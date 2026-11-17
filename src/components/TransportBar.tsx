import React from 'react'
import { Play, Pause, SkipForward, RotateCcw } from 'lucide-react'
import { useStore } from '../store/useStore'
import { useActiveExtensions } from '../store/extensionStore'
import { getScenario } from '../store/simulationEngine'

export function TransportBar() {
  const transportState = useStore(s => s.transportState)
  const currentTime = useStore(s => s.currentTime)
  const speed = useStore(s => s.speed)
  const hasStorePlayable = useStore(s => s.hasPlayableContent)
  const play = useStore(s => s.play)
  const pause = useStore(s => s.pause)
  const stop = useStore(s => s.stop)
  const step = useStore(s => s.step)
  const seek = useStore(s => s.seek)
  const setSpeed = useStore(s => s.setSpeed)

  const activeExtensions = useActiveExtensions()
  const hasExtensionPlayable = activeExtensions.some(ext =>
    typeof ext.hasPlayableContent === 'function' ? ext.hasPlayableContent() : Boolean(ext.hasPlayableContent)
  )

  const scenario = getScenario()
  const duration = scenario?.duration ?? 15.0
  const isCircadianScale = duration > 3600

  const speedOptions = isCircadianScale
    ? [1, 60, 600, 3600, 7200]
    : [0.25, 0.5, 1, 2, 4]

  if (!hasStorePlayable && !hasExtensionPlayable) {
    return null
  }

  const isPlaying = transportState === 'playing'

  const cycleSpeed = () => {
    const currentIndex = speedOptions.indexOf(speed)
    const nextIndex = currentIndex === -1 || currentIndex === speedOptions.length - 1 ? 0 : currentIndex + 1
    setSpeed(speedOptions[nextIndex])
  }

  const formatTime = (t: number) => {
    if (isCircadianScale) {
      const h = Math.floor(t / 3600)
      const m = Math.floor((t % 3600) / 60)
      const s = Math.floor(t % 60)
      return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
    }
    return `${t.toFixed(1)}s`
  }

  const buttonStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 24,
    height: 24,
    borderRadius: 4,
    border: '1px solid var(--ui-border)',
    backgroundColor: 'var(--bg-secondary)',
    color: 'var(--text-primary)',
    cursor: 'pointer',
    padding: 0
  }

  return (
    <div
      style={{
        height: 30,
        backgroundColor: 'var(--bg-shell)',
        borderTop: '1px solid var(--ui-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 10px',
        zIndex: 20,
        flexShrink: 0,
        userSelect: 'none'
      }}
    >
      {/* Left: Playback Controls */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button
          type="button"
          onClick={isPlaying ? pause : play}
          style={{
            ...buttonStyle,
            backgroundColor: isPlaying ? 'var(--accent-active)' : 'var(--bg-secondary)',
            color: isPlaying ? 'var(--text-on-accent, #fff)' : 'var(--text-primary)'
          }}
          title={isPlaying ? 'Pause' : 'Play'}
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? <Pause size={13} /> : <Play size={13} style={{ marginLeft: 1 }} />}
        </button>

        <button
          type="button"
          onClick={() => step(isCircadianScale ? 60 : undefined)}
          style={buttonStyle}
          title="Step forward"
          aria-label="Step forward"
        >
          <SkipForward size={13} />
        </button>

        <button
          type="button"
          onClick={stop}
          style={buttonStyle}
          title="Reset to start"
          aria-label="Reset to start"
        >
          <RotateCcw size={12} />
        </button>

        {/* Time Readout */}
        <div
          style={{
            fontFamily: 'monospace',
            fontSize: '11px',
            color: 'var(--text-secondary)',
            marginLeft: 8,
            minWidth: isCircadianScale ? 62 : 44
          }}
        >
          {formatTime(currentTime)}
        </div>
      </div>

      {/* Center: Seek Slider */}
      <div style={{ flex: 1, maxWidth: 360, margin: '0 12px', display: 'flex', alignItems: 'center' }}>
        <input
          type="range"
          min={0}
          max={duration}
          step={isCircadianScale ? 60 : 0.1}
          value={Math.min(duration, currentTime)}
          onChange={(e) => seek(parseFloat(e.target.value))}
          style={{
            width: '100%',
            cursor: 'pointer',
            accentColor: 'var(--accent-active)',
            height: 4
          }}
          title={`Seek: ${formatTime(currentTime)}`}
          aria-label="Seek simulation timeline"
        />
      </div>

      {/* Right: Speed & State Indicator */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button
          type="button"
          onClick={cycleSpeed}
          style={{
            padding: '2px 7px',
            borderRadius: 4,
            border: '1px solid var(--ui-border)',
            backgroundColor: 'var(--bg-secondary)',
            color: 'var(--text-secondary)',
            fontSize: '11px',
            fontFamily: 'monospace',
            cursor: 'pointer'
          }}
          title="Playback speed (click to cycle)"
        >
          {speed}×
        </button>

        {/* Small state pill */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            fontSize: '10px',
            textTransform: 'uppercase',
            letterSpacing: '0.5px',
            color: isPlaying ? 'var(--accent-active)' : 'var(--text-muted)'
          }}
        >
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              backgroundColor: isPlaying
                ? 'var(--accent-active)'
                : transportState === 'paused'
                  ? 'var(--accent-warning, #d97706)'
                  : 'var(--text-muted)'
            }}
          />
          <span>{transportState}</span>
        </div>
      </div>
    </div>
  )
}
