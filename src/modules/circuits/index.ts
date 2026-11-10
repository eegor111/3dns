import { GitBranch } from 'lucide-react'
import type { AppModule, VariableDescriptor, SimulationBinding } from '../../types/engine'
import { CircuitsPanel } from './CircuitsPanel'
import { Circuits2DView } from './Circuits2DView'
import { CircuitsScene } from './CircuitsScene'
import { CircuitsInspectorCard } from './CircuitsInspectorCard'
import { useCircuitsStore } from './circuitsStore'
import { baroreflexSigmoidModel } from './models/baroreflexSigmoid'
import { circadianModulationModel } from './models/circadianModulation'

export const BAROREFLEX_VARIABLES: VariableDescriptor[] = [
  {
    id: 'neuro.sympathetic_outflow',
    label: 'Sympathetic Outflow',
    unit: '1',
    normalRange: [0.0, 1.0],
    source: {
      title: 'A mathematical model to assess changes in the baroreceptor reflex',
      authors: 'B. B. Kent, J. W. Drane, B. Blumenstein, J. W. Manning',
      year: 1972,
      citation: 'Cardiology, 57(5), pp. 295–310'
    },
    defaultValue: 0.20
  },
  {
    id: 'neuro.vagal_outflow',
    label: 'Vagal Outflow',
    unit: '1',
    normalRange: [0.0, 1.0],
    source: {
      title: 'A mathematical model to assess changes in the baroreceptor reflex',
      authors: 'B. B. Kent, J. W. Drane, B. Blumenstein, J. W. Manning',
      year: 1972,
      citation: 'Cardiology, 57(5), pp. 295–310'
    },
    defaultValue: 0.80
  },
  {
    id: 'neuro.baroreflex_setpoint',
    label: 'Baroreflex Centering Setpoint',
    unit: 'mm[Hg]',
    normalRange: [80.0, 105.0],
    source: {
      title: 'Modeling the circadian variability of ambulatorily monitored blood pressure by multiple-component analysis',
      authors: 'R. C. Hermida, D. E. Ayala, J. R. Fernández, A. Mojón, I. Alonso, C. Calvo',
      year: 2002,
      citation: 'Chronobiology International, 19(2), pp. 461–481'
    },
    defaultValue: 92.0
  },
  {
    id: 'neuro.circadian_phase',
    label: 'Circadian Cycle Phase',
    unit: '1',
    normalRange: [0.0, 1.0],
    source: {
      title: 'Circadian rhythm of blood pressure: clinical and pathophysiological aspects',
      authors: 'F. Portaluppi, M. H. Smolensky, R. C. Hermida',
      year: 2012,
      citation: 'Dialogues in Clinical Neuroscience, 14(3), pp. 253–265'
    },
    defaultValue: 0.0
  }
]

export const BAROREFLEX_BINDINGS: SimulationBinding[] = [
  {
    id: 'circuits.map_to_heart',
    variableId: 'cardio.mean_arterial_pressure',
    structureKey: 'Heart.g',
    channel: 'brightness',
    valueRange: [50.0, 110.0],
    outputRange: [0.4, 2.0]
  },
  {
    id: 'circuits.map_to_vagus_l',
    variableId: 'cardio.mean_arterial_pressure',
    structureKey: 'Vagus nerve (X).l',
    channel: 'brightness',
    valueRange: [50.0, 110.0],
    outputRange: [0.4, 2.0]
  },
  {
    id: 'circuits.map_to_vagus_r',
    variableId: 'cardio.mean_arterial_pressure',
    structureKey: 'Vagus nerve (X).r',
    channel: 'brightness',
    valueRange: [50.0, 110.0],
    outputRange: [0.4, 2.0]
  },
  {
    id: 'circuits.sna_to_symp_l',
    variableId: 'neuro.sympathetic_outflow',
    structureKey: 'Sympathetic trunk.l',
    channel: 'brightness',
    valueRange: [0.1, 0.9],
    outputRange: [0.5, 2.2]
  },
  {
    id: 'circuits.sna_to_symp_r',
    variableId: 'neuro.sympathetic_outflow',
    structureKey: 'Sympathetic trunk.r',
    channel: 'brightness',
    valueRange: [0.1, 0.9],
    outputRange: [0.5, 2.2]
  },
  {
    id: 'circuits.circadian_to_hypothalamus',
    variableId: 'neuro.baroreflex_setpoint',
    structureKey: 'Hypothalamus',
    channel: 'brightness',
    valueRange: [84.0, 100.0],
    outputRange: [0.5, 2.0]
  }
]

export function hasCircuitData(entityId: string | null): boolean {
  if (!entityId) return false
  const circuit = useCircuitsStore.getState().circuit
  if (!circuit) return false
  return circuit.nodes.some(
    n => n.entityIds?.includes(entityId) || n.hostEntityIds?.includes(entityId)
  )
}

export const CircuitsModule: AppModule = {
  id: 'circuits',
  name: 'Circuits',
  description: 'Functional neurobiological control loops and pathways (e.g. baroreflex), with a 2D circuit diagram, 3D multi-highlight, disturbance stepping, and graded evidence sources.',
  icon: GitBranch,
  hasPlayableContent: true,
  variables: BAROREFLEX_VARIABLES,
  models: [baroreflexSigmoidModel, circadianModulationModel],
  bindings: BAROREFLEX_BINDINGS,
  sidebarPanels: [
    {
      id: 'circuits',
      icon: GitBranch,
      label: 'Circuits',
      component: CircuitsPanel,
      defaultPosition: 'left',
      order: 20
    }
  ],
  canvases: [
    {
      id: 'circuits-2d',
      label: '2D Circuit Diagram',
      icon: GitBranch,
      component: Circuits2DView
    }
  ],
  bottomPanels: [
    {
      id: 'circuits-2d-panel',
      label: '2D Circuit Diagram',
      icon: GitBranch,
      component: Circuits2DView
    }
  ],
  sceneComponent: CircuitsScene,
  inspectorContributions: [
    {
      id: 'circuits-role',
      label: 'Circuit Role',
      opens: 'circuits-2d',
      predicate: (id) => hasCircuitData(id),
      component: CircuitsInspectorCard
    }
  ],
  onActivate: () => {
    const store = useCircuitsStore.getState()
    if (store.isLoaded) {
      store.sync3DHighlights()
    } else {
      store.loadBaroreflex()
    }
  },
  onDeactivate: () => {
    useCircuitsStore.getState().clearAll()
  }
}

export * from './circuitsStore'
export * from './CircuitsPanel'
export * from './Circuits2DView'
export * from './CircuitsScene'
export * from './CircuitsInspectorCard'
