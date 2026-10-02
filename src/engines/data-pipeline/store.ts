import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface BlendNode {
  id: string;
  name: string;
  type: 'collection' | 'mesh';
  children?: BlendNode[];
  poly_count?: number;
  vert_count?: number;
  center?: [number, number, number];
}

export interface ModelMetadata {
  fileName: string;
  fileSize: number;
  vertexCount: number;
  meshCount: number;
  materials: string[];
}

interface DataPipelineStore {
  // State from previous iterations
  fileUrl: string | null;
  metadata: ModelMetadata | null;
  decimationTarget: number;
  
  // New State for Introspection & Export
  hierarchyData: BlendNode | null;
  previewManifest: Record<string, boolean>;
  renderManifest: Record<string, boolean>;
  selectedNode: BlendNode | null;
  
  previewQueue: string[];
  renderQueue: { name: string, ratio: number }[];
  
  // Actions
  setFileUrl: (url: string | null) => void;
  setMetadata: (data: ModelMetadata | null) => void;
  setDecimationTarget: (target: number) => void;
  
  setHierarchyData: (data: BlendNode | null) => void;
  setPreviewManifest: (data: Record<string, boolean>) => void;
  setRenderManifest: (data: Record<string, boolean>) => void;
  setSelectedNode: (node: BlendNode | null) => void;
  setPreviewActive: (active: boolean) => void;
  
  addToPreviewQueue: (nodeName: string) => void;
  addManyToPreviewQueue: (nodeNames: string[]) => void;
  removeFromPreviewQueue: (nodeName: string) => void;
  clearPreviewQueue: () => void;

  addToRenderQueue: (nodeName: string, ratio: number) => void;
  addManyToRenderQueue: (nodes: {name: string, ratio: number}[]) => void;
  removeFromRenderQueue: (nodeName: string) => void;
  clearRenderQueue: () => void;
}

export const useDataPipelineStore = create<DataPipelineStore>()(
  persist(
    (set) => ({
      fileUrl: null,
      metadata: null,
      decimationTarget: 0.5,
      hierarchyData: null,
      previewManifest: {},
      renderManifest: {},
      selectedNode: null,
      previewActive: false,
      previewQueue: [],
      renderQueue: [],
      
      setFileUrl: (url) => set({ fileUrl: url }),
      setMetadata: (data) => set({ metadata: data }),
      setDecimationTarget: (target) => set({ decimationTarget: target }),
      
      setHierarchyData: (data) => set({ hierarchyData: data }),
      setPreviewManifest: (data) => set({ previewManifest: data }),
      setRenderManifest: (data) => set({ renderManifest: data }),
      setSelectedNode: (node) => set({ selectedNode: node }),
      setPreviewActive: (active) => set({ previewActive: active }),
      
      addToPreviewQueue: (nodeName) => set((state) => {
        const queue = state.previewQueue || [];
        if (!queue.includes(nodeName)) {
          return { previewQueue: [...queue, nodeName] }
        }
        return state;
      }),
      addManyToPreviewQueue: (nodeNames) => set((state) => {
        const queue = state.previewQueue || [];
        const newNames = nodeNames.filter(n => !queue.includes(n));
        return { previewQueue: [...queue, ...newNames] };
      }),
      removeFromPreviewQueue: (nodeName) => set((state) => ({
        previewQueue: (state.previewQueue || []).filter(n => n !== nodeName)
      })),
      clearPreviewQueue: () => set({ previewQueue: [] }),

      addToRenderQueue: (nodeName, ratio) => set((state) => {
        const queue = state.renderQueue || [];
        const filtered = queue.filter(n => n.name !== nodeName);
        return { renderQueue: [...filtered, { name: nodeName, ratio }] };
      }),
      addManyToRenderQueue: (nodes) => set((state) => {
        const queue = state.renderQueue || [];
        const namesToAdd = nodes.map(n => n.name);
        const filtered = queue.filter(n => !namesToAdd.includes(n.name));
        return { renderQueue: [...filtered, ...nodes] };
      }),
      removeFromRenderQueue: (nodeName) => set((state) => ({
        renderQueue: (state.renderQueue || []).filter(n => n.name !== nodeName)
      })),
      clearRenderQueue: () => set({ renderQueue: [] })
    }),
    {
      name: 'data-pipeline-storage',
      partialize: (state) => ({ previewQueue: state.previewQueue, renderQueue: state.renderQueue }),
    }
  )
)
