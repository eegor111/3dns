import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useEntityRegistry } from '@core/store'

interface ZAnatomyState {
  hideUnavailable: boolean
  editChunkMode: boolean
  chunkVersion: number

  setHideUnavailable: (hide: boolean) => void
  setEditChunkMode: (val: boolean) => void
  bumpChunkVersion: () => void
}

export const useZAnatomyStore = create<ZAnatomyState>()(
  persist(
    (set) => ({
      hideUnavailable: false,
      editChunkMode: false,
      chunkVersion: 0,

      setHideUnavailable: (hideUnavailable) => set({ hideUnavailable }),
      setEditChunkMode: (editChunkMode) => {
        set({ editChunkMode })
        useEntityRegistry.getState().setAllowUnloadedToggle(editChunkMode)
      },
      bumpChunkVersion: () => set((state) => ({ chunkVersion: state.chunkVersion + 1 }))
    }),
    {
      name: '3dns:zanatomy',
      partialize: (state) => ({
        hideUnavailable: state.hideUnavailable,
        editChunkMode: state.editChunkMode
      }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          useEntityRegistry.getState().setAllowUnloadedToggle(state.editChunkMode)
        }
      }
    }
  )
)
