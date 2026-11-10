import { Activity } from 'lucide-react'
import type { AppModule, SimulationBinding } from '../../types/engine'
import { CARDIO_VARIABLES } from './variables'
import { windkessel2ElementModel } from './models/windkessel2Element'
import { standUpScenario } from './scenarios/standUp'
import { circadianDayScenario } from './scenarios/circadianDay'
import { DynamicsCanvas } from './DynamicsCanvas'
import { setScenario } from '../../store/simulationEngine'

export { standUpScenario, circadianDayScenario }

export const BODY_BASE_BINDINGS: SimulationBinding[] = [
  {
    id: 'body-base.binding.map_heart',
    variableId: 'cardio.mean_arterial_pressure',
    structureKey: 'Heart.g',
    channel: 'brightness',
    valueRange: [50.0, 110.0],
    outputRange: [0.4, 2.0]
  }
]

export const BodyBaseModule: AppModule = {
  id: 'body-base',
  name: 'Body Base',
  description: 'First-principles cardiovascular hemodynamics and Windkessel arterial mechanics, with dynamic simulation plotting.',
  icon: Activity,
  hasPlayableContent: true,
  variables: CARDIO_VARIABLES,
  models: [windkessel2ElementModel],
  bindings: BODY_BASE_BINDINGS,
  canvases: [
    {
      id: 'dynamics-trace',
      label: 'Dynamics Trace',
      icon: Activity,
      component: DynamicsCanvas
    }
  ],
  bottomPanels: [
    {
      id: 'dynamics-trace-panel',
      label: 'Dynamics Trace',
      icon: Activity,
      component: DynamicsCanvas
    }
  ],
  init: () => {
    setScenario(standUpScenario)
  },
  onActivate: () => {
    setScenario(standUpScenario)
  }
}
