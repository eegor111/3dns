import { create } from 'zustand'

export interface ModelMetadata {
  fileName: string;
  fileSize: number;
  vertexCount: number;
  meshCount: number;
  materials: string[];
}

interface DataPipelineStore {
  fileUrl: string | null;
  metadata: ModelMetadata | null;
  decimationTarget: number;
  
  setFileUrl: (url: string | null) => void;
  setMetadata: (data: ModelMetadata | null) => void;
  setDecimationTarget: (target: number) => void;
}

export const useDataPipelineStore = create<DataPipelineStore>((set) => ({
  fileUrl: null,
  metadata: null,
  decimationTarget: 0.5,
  
  setFileUrl: (url) => set({ fileUrl: url }),
  setMetadata: (data) => set({ metadata: data }),
  setDecimationTarget: (target) => set({ decimationTarget: target })
}))
