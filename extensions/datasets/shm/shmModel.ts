import type { ModelParameter, SimulationModel, VariableDescriptor, VariableSource } from '@core/types'
import type { FmuInstance } from './fmuRuntime'

/**
 * Seidel-Herzel model of the human baroreflex (Modelica implementation by Schölzel et al.).
 * Beat-by-beat: the heart, arterial pressure, baroreceptors, sympathetic and vagal nerves,
 * their transmitters at the heart and vessels, and breathing.
 */
export const SHM_FILE = 'SHM_SeidelThesisFull'

export const SHM_SOURCE: VariableSource = {
  title: 'Modeling of the human baroreflex (Seidel-Herzel model), Modelica implementation',
  authors: 'Seidel H, Herzel H; Schölzel C, Goesmann A, Ernst G, Dominik A',
  year: 2015,
  doi: '10.3384/ecp15118367',
  citation: 'Seidel H (1997) PhD thesis, Humboldt University Berlin. Schölzel C et al. (2015) Proc. 11th International Modelica Conference. Code: github.com/CSchoel/shm (MIT).'
}

/** How the bright "flash" of each heartbeat fades, in seconds. Visual only, not part of the model. */
const BEAT_FADE_S = 0.18

/** One app variable read from the model */
interface ShmOutput {
  descriptor: VariableDescriptor
  read: (get: (name: string) => number) => number
  /** Model variables this output needs */
  needs: string[]
}

/**
 * Normal ranges are common textbook adult values for pressure and heart rate. Nerve activities are
 * in the model's own units; their "normal" ranges are the model's resting band, used only to scale visuals.
 */
const OUTPUTS: ShmOutput[] = [
  {
    needs: ['blood.vessel.pressure'],
    read: (get) => get('blood.vessel.pressure'),
    descriptor: { id: 'cardio.arterial_pressure', label: 'Blood pressure', unit: 'mm[Hg]', normalRange: [70, 140], defaultValue: 100, source: SHM_SOURCE, description: 'Pressure in the arteries, rising with each beat and falling between beats.' }
  },
  {
    needs: ['heart.contraction.T'],
    read: (get) => 60 / Math.max(get('heart.contraction.T'), 0.2),
    descriptor: { id: 'cardio.heart_rate', label: 'Heart rate', unit: '/min', normalRange: [55, 100], defaultValue: 62, source: SHM_SOURCE, description: 'Beats per minute, from the time between the last two beats.' }
  },
  {
    needs: ['heart.contraction.T_passed'],
    read: (get) => Math.exp(-get('heart.contraction.T_passed') / BEAT_FADE_S),
    descriptor: { id: 'cardio.heartbeat', label: 'Heartbeat', unit: '1', normalRange: [0, 1], defaultValue: 0, source: SHM_SOURCE, description: '1 at the moment of a beat, fading over a fifth of a second (a visual cue, not a model quantity).' }
  },
  {
    needs: ['baro.signal.activation'],
    read: (get) => get('baro.signal.activation'),
    descriptor: { id: 'nerve.baroreceptor_activity', label: 'Pressure sensors (baroreceptors)', unit: '1', normalRange: [35, 65], defaultValue: 49, source: SHM_SOURCE, description: 'Firing of the pressure sensors in the neck, in the model\'s own units.' }
  },
  {
    needs: ['sym.signal.activation'],
    read: (get) => get('sym.signal.activation'),
    descriptor: { id: 'nerve.sympathetic_activity', label: 'Fight-or-flight nerves (sympathetic)', unit: '1', normalRange: [5, 25], defaultValue: 14, source: SHM_SOURCE, description: 'Sympathetic nerve activity, in the model\'s own units.' }
  },
  {
    needs: ['para.signal.activation'],
    read: (get) => get('para.signal.activation'),
    descriptor: { id: 'nerve.vagal_activity', label: 'Rest-and-digest nerve (vagus)', unit: '1', normalRange: [60, 110], defaultValue: 84, source: SHM_SOURCE, description: 'Vagal (parasympathetic) nerve activity, in the model\'s own units.' }
  },
  {
    needs: ['lung.signal.activation'],
    read: (get) => get('lung.signal.activation'),
    descriptor: { id: 'resp.breathing', label: 'Breathing', unit: '1', normalRange: [0, 1], defaultValue: 0, source: SHM_SOURCE, description: 'Breathing in (1) or out (0).' }
  }
]

export const SHM_VARIABLES: VariableDescriptor[] = OUTPUTS.map((o) => o.descriptor)

/**
 * Controls, in % of the resting value (100 = rest). `toModel` turns the % into the model value(s).
 * Every model setting here was checked to take effect while running (bundles/shm/sources/shm_probe.js).
 */
export interface ShmControl {
  key: string
  label: string
  description: string
  min: number
  max: number
  /** Model parameter name → how its resting value scales with the % */
  targets: { name: string; scale: (rest: number, percent: number) => number }[]
}

const times = (rest: number, percent: number) => (rest * percent) / 100
/** For periods (seconds per beat or breath): a higher rate % means a shorter period */
const perRate = (rest: number, percent: number) => rest / Math.max(percent / 100, 0.05)

export const SHM_CONTROLS: ShmControl[] = [
  {
    key: 'sympathetic',
    label: 'Fight-or-flight drive',
    description: 'Background activity of the sympathetic nerves to the heart and vessels.',
    min: 0,
    max: 300,
    targets: [{ name: 'sym_base_activity', scale: times }]
  },
  {
    key: 'vagal',
    label: 'Rest-and-digest drive',
    description: 'Background activity of the vagus nerve, which slows the heart.',
    min: 0,
    max: 500,
    targets: [{ name: 'para_base_activity', scale: times }]
  },
  {
    key: 'vagusEffect',
    label: 'Heart listens to the vagus',
    description: 'How strongly the pacemaker responds to the vagus nerve (acetylcholine). Atropine blocks this.',
    min: 0,
    max: 200,
    targets: [{ name: 'sinus_k_sAc', scale: times }]
  },
  {
    key: 'adrenalineEffect',
    label: 'Heart listens to fight-or-flight',
    description: 'How strongly the pacemaker and heart muscle respond to norepinephrine. Beta-blockers reduce this.',
    min: 0,
    max: 200,
    targets: [
      { name: 'sinus_k_sNe', scale: times },
      { name: 'heart_k_S_vNe', scale: times }
    ]
  },
  {
    key: 'pacemaker',
    label: "Heart's own rhythm",
    description: 'Rate of the pacemaker when no nerve acts on it.',
    min: 50,
    max: 200,
    targets: [{ name: 'sinus_T_0', scale: perRate }]
  },
  {
    key: 'vesselTightness',
    label: 'Vessel tightness',
    description: 'How slowly blood drains from the arteries into the body. Higher = narrower small vessels.',
    min: 25,
    max: 300,
    targets: [{ name: 'heart_tau_wind0', scale: times }]
  },
  {
    key: 'variability',
    label: 'Natural variability',
    description: 'Random beat-to-beat and breath-to-breath variation, as in real people (the model authors\' noise terms).',
    min: 0,
    max: 100,
    targets: [
      { name: 'sinus_sigma_T_0', scale: times },
      { name: 'lung_sigma_T_r', scale: times }
    ]
  },
  {
    key: 'breathing',
    label: 'Breathing rate',
    description: 'Breaths per minute, relative to rest (15 per minute).',
    min: 25,
    max: 300,
    targets: [{ name: 'lung_T_r0', scale: perRate }]
  }
]

/** Controls shown as an on/off switch instead of a slider (0 % or 100 %) */
export const SHM_SWITCHES = new Set(['variability'])

/** Ready-made situations: each sets the sliders (all others go back to 100 %; switches stay as they are). */
export interface ShmSituation {
  id: string
  label: string
  /** One plain sentence on what to watch for */
  story: string
  controls: Record<string, number>
}

export const SHM_SITUATIONS: ShmSituation[] = [
  {
    id: 'rest',
    label: 'Rest',
    story: 'A calm body. Each beat pushes pressure up; pressure sensors in the neck report it, and the vagus keeps the heart slow.',
    controls: {}
  },
  {
    id: 'stress',
    label: 'Stress',
    story: 'Fight-or-flight nerves fire harder: vessels tighten and pressure climbs. The sensors notice and the vagus pushes back, so the heart barely speeds up.',
    controls: { sympathetic: 300 }
  },
  {
    id: 'atropine',
    label: 'Atropine',
    story: 'The heart stops listening to the vagus nerve. With the brake released, the heart speeds up.',
    controls: { vagusEffect: 0 }
  },
  {
    id: 'betaBlocker',
    label: 'Beta-blocker',
    story: 'The heart ignores fight-or-flight signals: it beats slower and weaker, and pressure falls.',
    controls: { adrenalineEffect: 0 }
  },
  {
    id: 'narrowVessels',
    label: 'Narrow vessels',
    story: 'Small vessels tighten, so pressure rises. The pressure sensors fire, fight-or-flight goes quiet and the vagus slows the heart.',
    controls: { vesselTightness: 200 }
  },
  {
    id: 'slowBreathing',
    label: 'Slow breathing',
    story: 'Breathing slows to about 7 breaths a minute. Watch the breathing trace stretch out.',
    controls: { breathing: 50 }
  }
]

/** Engine parameters for the controls. Sliders change `.value`; the model applies it on the next step. */
export const SHM_PARAMETERS: Record<string, ModelParameter> = Object.fromEntries(
  SHM_CONTROLS.map((c) => [c.key, { id: c.key, label: c.label, value: 100, unit: '%', source: SHM_SOURCE, description: c.description }])
)

/**
 * Wraps the loaded FMU as an engine model.
 *
 * Exception to the engine's "pure step" rule: the real state lives inside the FMU, not in `state`.
 * `state.t` (model time in seconds) only tells us where the engine thinks we are, so a reset or a
 * seek (which restart from t = 0) can restart the FMU too.
 */
export function createShmModel(fmu: FmuInstance): SimulationModel {
  const refOf = (name: string) => {
    const variable = fmu.variables.get(name)
    if (!variable) throw new Error(`SHM: variable ${name} not found`)
    return variable
  }
  const vrByName = new Map<string, number>()
  for (const o of OUTPUTS) for (const n of o.needs) vrByName.set(n, refOf(n).valueReference)
  const get = (name: string) => fmu.getReal(vrByName.get(name) ?? -1)

  const controls = SHM_CONTROLS.map((c) => ({
    key: c.key,
    targets: c.targets.map((t) => {
      const variable = refOf(t.name)
      if (variable.start === undefined) throw new Error(`SHM: ${t.name} has no resting value`)
      return { vr: variable.valueReference, rest: variable.start, scale: t.scale }
    })
  }))
  /** Last % applied per control; cleared when the FMU restarts with its own resting values */
  let applied: Record<string, number> = {}
  const applyControls = (params: Readonly<Record<string, number>>) => {
    for (const c of controls) {
      const percent = params[c.key] ?? 100
      if (applied[c.key] === percent) continue
      for (const t of c.targets) fmu.setReal(t.vr, t.scale(t.rest, percent))
      applied[c.key] = percent
    }
  }

  const readOutputs = (): Record<string, number> => {
    const outputs: Record<string, number> = {}
    for (const o of OUTPUTS) outputs[o.descriptor.id] = o.read(get)
    return outputs
  }

  let fmuTime = 0

  return {
    id: 'shm.baroreflex',
    label: 'Seidel-Herzel baroreflex',
    description: 'Beat-by-beat heart, blood pressure, pressure sensors, sympathetic and vagal nerves, and breathing.',
    inputs: [],
    outputs: OUTPUTS.map((o) => o.descriptor.id),
    parameters: SHM_PARAMETERS,
    initialState: { t: 0 },
    step: (state, dt, _inputs, params) => {
      const t = state.t ?? 0
      if (t === 0 && fmuTime !== 0) {
        fmu.reset()
        fmuTime = 0
        applied = {}
      }
      applyControls(params)
      if (dt > 0) {
        fmu.doStep(fmuTime, dt)
        fmuTime += dt
      }
      return { nextState: { t: t + dt }, outputs: readOutputs() }
    }
  }
}
