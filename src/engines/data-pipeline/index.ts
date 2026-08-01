import { Database, SlidersHorizontal } from 'lucide-react';
import type { AppEngine } from '../../types/engine';
import { FileUploaderPanel } from './FileUploaderPanel';
import { MetadataPanel } from './MetadataPanel';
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
      id: 'dp-upload',
      icon: Database,
      label: 'Model Uploader',
      component: FileUploaderPanel,
      defaultPosition: 'left'
    },
    {
      id: 'dp-inspector',
      icon: SlidersHorizontal,
      label: 'Model Metadata',
      component: MetadataPanel,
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
