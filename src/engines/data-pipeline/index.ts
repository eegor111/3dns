import { Database, SlidersHorizontal, ListTree, BookOpen } from 'lucide-react';
import type { AppEngine } from '../../types/engine';
import { BlendExplorerPanel } from './BlendExplorerPanel';
import { InspectorOverridePanel } from './InspectorOverridePanel';
import { ControlsPanel } from './ControlsPanel';
import { DataPipelineScene } from './DataPipelineScene';
import { DataPipelineBottomPanel } from './BottomPanel';
import { useDataPipelineStore } from './store';

export const DataPipelineEngine: AppEngine = {
  id: 'data-pipeline',
  name: 'Data Pipeline',
  description: 'Inspect, validate, and decimate local 3D models before shipping.',
  icon: Database,
  
  sidebarPanels: [
    {
      id: 'dp-explorer',
      icon: ListTree,
      label: 'Blender Explorer',
      component: BlendExplorerPanel,
      defaultPosition: 'left'
    },
    {
      id: 'inspector', // This ID explicitly overwrites the base App Inspector panel
      icon: BookOpen,
      label: 'Inspector',
      component: InspectorOverridePanel,
      defaultPosition: 'right'
    },
    {
      id: 'dp-controls',
      icon: SlidersHorizontal,
      label: 'Controls',
      component: ControlsPanel,
      defaultPosition: 'right'
    }
  ],
  
  bottomPanel: DataPipelineBottomPanel,
  
  sceneComponent: DataPipelineScene,
  
  onActivate: () => {
    // We can clear old states or set up if needed
  },
  
  onDeactivate: () => {
    const fileUrl = useDataPipelineStore.getState().fileUrl;
    if (fileUrl) {
      URL.revokeObjectURL(fileUrl);
      useDataPipelineStore.getState().setFileUrl(null);
      useDataPipelineStore.getState().setMetadata(null);
    }
  }
};
