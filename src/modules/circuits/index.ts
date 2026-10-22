import { GitBranch } from 'lucide-react'
import type { AppModule } from '../../types/engine'
import { CircuitsPanel } from './CircuitsPanel'
import { Circuits2DView } from './Circuits2DView'
import { CircuitsScene } from './CircuitsScene'
import { CircuitsInspectorCard } from './CircuitsInspectorCard'
import { useCircuitsStore } from './circuitsStore'

export const CircuitsModule: AppModule = {
  id: 'circuits',
  name: 'Circuits',
  description: 'Functional neurobiological control loops and pathways (e.g. baroreflex), with a 2D circuit diagram, 3D multi-highlight, disturbance stepping, and graded evidence sources.',
  icon: GitBranch,
  sidebarPanels: [
    {
      id: 'circuits',
      icon: GitBranch,
      label: 'Circuits',
      component: CircuitsPanel,
      defaultPosition: 'left'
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
