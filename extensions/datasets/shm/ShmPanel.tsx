import { HeartPulse, SlidersHorizontal, Sparkles, BookOpen } from 'lucide-react'
import { ActionGrid, ControlGroup, Note, PanelShell, Slider, Toggle } from '@core/ui'
import { useStore } from '@core/store'
import { useShmStore } from './shmStore'
import { SHM_CONTROLS, SHM_SITUATIONS, SHM_SOURCE, SHM_SWITCHES } from './shmModel'

/** Side panel: what the model is, situations to try, and the sliders they move. Telemetry is in the bottom panel. */
export function ShmPanel() {
  const status = useShmStore((s) => s.status)
  const error = useShmStore((s) => s.error)
  const controls = useShmStore((s) => s.controls)
  const situationId = useShmStore((s) => s.situation)
  const setControl = useShmStore((s) => s.setControl)
  const setSituation = useShmStore((s) => s.setSituation)
  const transportState = useStore((s) => s.transportState)
  const play = useStore((s) => s.play)

  const ready = status === 'ready'
  const situation = SHM_SITUATIONS.find((s) => s.id === situationId)

  const choose = (id: string) => {
    setSituation(id)
    if (transportState !== 'playing') play()
  }

  return (
    <PanelShell title="Seidel-Herzel model">
      <ControlGroup title="About this model" icon={BookOpen}>
        <Note title="Seidel & Herzel, Humboldt University Berlin (1997)">
          Heiko Seidel built this model for his PhD thesis under Hanspeter Herzel, a theoretical biologist who studies
          physiological rhythms. It combines known physiology of the heart, blood vessels, pressure sensors
          and nerves into one model that runs beat by beat.
        </Note>
        <Note title="Rebuilt in Modelica (2015)">
          Christopher Schölzel and colleagues (Technische Hochschule Mittelhessen) re-implemented it and showed at the
          International Modelica Conference that it reproduces the original program's results exactly. Their open-source
          code (MIT licence) is what runs here.
        </Note>
        <Note>
          A teaching approximation: real people vary, and drug effects are simplified to one setting each.
        </Note>
        {status === 'loading' && <Note>Loading model…</Note>}
        {status === 'error' && <Note title="Model could not be loaded">{error}</Note>}
      </ControlGroup>

      <ControlGroup title="What it shows" icon={HeartPulse}>
        <Note>
          Every heartbeat pushes blood pressure up. Pressure sensors in the neck tell the brainstem, which answers
          through two sets of nerves: fight-or-flight nerves speed the heart and tighten vessels, the vagus nerve slows
          the heart. Watch the heart flash with each beat and the nerves light up as they fire.
        </Note>
      </ControlGroup>

      <ControlGroup title="Try a situation" icon={Sparkles}>
        <ActionGrid
          columns={3}
          disabled={!ready}
          items={SHM_SITUATIONS.map((s) => ({ id: s.id, label: s.label, title: s.story, onTrigger: () => choose(s.id) }))}
        />
        <Note title={situation ? situation.label : 'Custom'}>
          {situation ? situation.story : 'You moved a slider by hand. Pick a situation to start from a known state.'}
        </Note>
      </ControlGroup>

      <ControlGroup title="Push the system" icon={SlidersHorizontal} aside="% of rest">
        {SHM_CONTROLS.filter((c) => SHM_SWITCHES.has(c.key)).map((c) => (
          <Toggle
            key={c.key}
            label={c.label}
            description={c.description}
            value={(controls[c.key] ?? 100) > 0}
            onChange={(on) => setControl(c.key, on ? 100 : 0)}
            disabled={!ready}
          />
        ))}
        {SHM_CONTROLS.filter((c) => !SHM_SWITCHES.has(c.key)).map((c) => (
          <Slider
            key={c.key}
            label={c.label}
            description={c.description}
            min={c.min}
            max={c.max}
            step={5}
            unit="%"
            value={controls[c.key] ?? 100}
            onChange={(v) => setControl(c.key, v)}
            disabled={!ready}
          />
        ))}
      </ControlGroup>

      <ControlGroup title="References" collapsible defaultCollapsed>
        <Note>{SHM_SOURCE.citation}</Note>
      </ControlGroup>
    </PanelShell>
  )
}
