import { Activity, HeartPulse } from 'lucide-react'
import type { ExtensionManifest, SimulationBinding } from '@core/types'
import { registerModel, unregisterModelsForExtension } from '@core/store'
import { loadFmu, type FmuInstance } from './fmuRuntime'
import { createShmModel, SHM_FILE, SHM_VARIABLES } from './shmModel'
import { useShmStore } from './shmStore'
import { ShmPanel } from './ShmPanel'
import { TelemetryPanel } from './TelemetryPanel'

/**
 * Seidel-Herzel extension: the human baroreflex (Modelica, MIT) compiled to WebAssembly.
 * Drives the heart, aorta, pressure-sensor nerve, sympathetic trunk, vagus and lungs through core bindings.
 * Data: `extensions/datasets/shm/data/` (served at /data/shm/). Build notes: bundles/shm/.
 */
const EXTENSION_ID = 'shm'
const dataUrl = `${import.meta.env.BASE_URL}data/shm/`

/** Canonical FIPAT keys (TA2 = anatomy, TNA = neuroanatomy) → variable → brightness */
const binding = (
  id: string,
  variableId: string,
  structureKey: string,
  valueRange: [number, number],
  outputRange: [number, number],
  description: string
): SimulationBinding => ({ id: `shm.${id}`, variableId, structureKey, channel: 'brightness', valueRange, outputRange, description })

const BINDINGS: SimulationBinding[] = [
  // Each beat flashes the heart
  binding('heart_beat', 'cardio.heartbeat', 'TA2:3932', [0, 1], [0.7, 2.6], 'Flashes at each heartbeat. The vagus nerve slows the beats down; fight-or-flight nerves speed them up and make them stronger.'),
  // Pressure in the aorta, rising and falling with every beat
  binding('aorta_pressure', 'cardio.arterial_pressure', 'TA2:4175', [60, 180], [0.5, 2.2], 'Brighter when pressure in the arteries is higher. It rises with each beat and falls as blood drains into the body.'),
  // Carotid-sinus pressure sensors report through the glossopharyngeal nerve
  binding('baro_nerve', 'nerve.baroreceptor_activity', 'TNA:6501', [20, 100], [0.4, 3], 'Carries signals from the pressure sensors in the carotid sinus (neck) to the brainstem. Higher pressure, more signals.'),
  // Fight-or-flight outflow
  binding('sympathetic_trunk', 'nerve.sympathetic_activity', 'TNA:6760', [0, 60], [0.4, 3], 'Fight-or-flight outflow to the heart and blood vessels. Fires more when pressure drops, less when it rises.'),
  // Vagal outflow: the nerve and its two brainstem nuclei
  binding('vagus_nerve', 'nerve.vagal_activity', 'TNA:6519', [40, 160], [0.4, 3], 'Rest-and-digest outflow that slows the heart. Fires more when pressure rises.'),
  binding('vagus_nucleus_ambiguus', 'nerve.vagal_activity', 'TNA:5387', [40, 160], [0.4, 3], 'One of the brainstem nuclei where the vagus nerve\'s heart-slowing signals start.'),
  binding('vagus_dorsal_nucleus', 'nerve.vagal_activity', 'TNA:5363', [40, 160], [0.4, 3], 'One of the brainstem nuclei where the vagus nerve\'s signals start.'),
  // Breathing
  binding('left_lung', 'resp.breathing', 'TA2:3299', [0, 1], [0.8, 1.6], 'Brighter while breathing in. Breathing also nudges the heart rate up and down.'),
  binding('right_lung', 'resp.breathing', 'TA2:3283', [0, 1], [0.8, 1.6], 'Brighter while breathing in. Breathing also nudges the heart rate up and down.'),
  binding('diaphragm', 'resp.breathing', 'TA2:2327', [0, 1], [0.8, 1.6], 'Brighter while breathing in, when the diaphragm contracts.')
]

let fmu: FmuInstance | null = null
/** Bumped on each start/stop so a slow load can tell it was cancelled */
let loadGeneration = 0

async function startModel(): Promise<void> {
  const generation = ++loadGeneration
  useShmStore.setState({ status: 'loading', error: null })
  try {
    const loaded = await loadFmu(dataUrl, SHM_FILE)
    if (generation !== loadGeneration) {
      loaded.free()
      return
    }
    fmu = loaded
    registerModel(createShmModel(loaded), EXTENSION_ID)
    useShmStore.setState({ status: 'ready' })
  } catch (error) {
    console.error('[shm] could not load model', error)
    if (generation === loadGeneration) useShmStore.setState({ status: 'error', error: String(error) })
  }
}

function stopModel(): void {
  loadGeneration++
  unregisterModelsForExtension(EXTENSION_ID)
  fmu?.free()
  fmu = null
  useShmStore.setState({ status: 'idle' })
}

export const ShmExtension: ExtensionManifest = {
  id: EXTENSION_ID,
  name: 'Seidel-Herzel model',
  description: 'How nerves keep blood pressure steady, beat by beat: heart, pressure sensors, fight-or-flight and vagus nerves, breathing.',
  icon: HeartPulse,
  hasPlayableContent: true,
  variables: SHM_VARIABLES,
  bindings: BINDINGS,
  sidebarPanels: [
    { id: 'shm', icon: HeartPulse, label: 'Seidel-Herzel', component: ShmPanel, defaultPosition: 'right', order: 30 }
  ],
  bottomPanels: [{ id: 'shm.telemetry', label: 'Seidel-Herzel', icon: Activity, component: TelemetryPanel }],
  onActivate: () => {
    void startModel()
  },
  onDeactivate: stopModel
}

export default ShmExtension
