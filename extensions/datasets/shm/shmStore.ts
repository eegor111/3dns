import { create } from 'zustand'
import { SHM_CONTROLS, SHM_PARAMETERS, SHM_SITUATIONS, SHM_SWITCHES } from './shmModel'

export type ShmStatus = 'idle' | 'loading' | 'ready' | 'error'

interface ShmState {
  status: ShmStatus
  error: string | null
  /** Slider values in % of rest, mirrored for the UI (the model reads SHM_PARAMETERS) */
  controls: Record<string, number>
  /** Chosen situation, or 'custom' once a slider was moved by hand */
  situation: string
  setControl: (key: string, percent: number) => void
  setSituation: (id: string) => void
}

const restingControls = (): Record<string, number> => Object.fromEntries(SHM_CONTROLS.map((c) => [c.key, 100]))

function applyToModel(controls: Record<string, number>) {
  for (const [key, value] of Object.entries(controls)) {
    const parameter = SHM_PARAMETERS[key]
    if (parameter) parameter.value = value
  }
}

export const useShmStore = create<ShmState>((set) => ({
  status: 'idle',
  error: null,
  controls: restingControls(),
  situation: 'rest',
  setControl: (key, percent) => {
    const parameter = SHM_PARAMETERS[key]
    if (parameter) parameter.value = percent
    // Switches don't change the situation; sliders make it 'custom'
    set((s) => ({ controls: { ...s.controls, [key]: percent }, situation: SHM_SWITCHES.has(key) ? s.situation : 'custom' }))
  },
  setSituation: (id) => {
    const situation = SHM_SITUATIONS.find((s) => s.id === id)
    if (!situation) return
    set((s) => {
      const switches = Object.fromEntries([...SHM_SWITCHES].map((k) => [k, s.controls[k] ?? 100]))
      const controls = { ...restingControls(), ...switches, ...situation.controls }
      applyToModel(controls)
      return { controls, situation: id }
    })
  }
}))
