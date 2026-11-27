import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  updateEntitySourcePalette,
  updateEntitySourceState,
  useEntityRegistry,
  useStore
} from '@core/store'
import { isZAnatomyGroupVisibleByDefault, zanatomyGroups } from './zanatomyData'
import { resolveZAnatomyPalette, type ColorMode } from './zanatomyPalette'

export type ChunkMode = 'core' | 'anatomical'
export type { ColorMode }

function readLegacySetting<T>(key: string, fallback: T): T {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('3dns-settings') : null
    if (raw) {
      const val = JSON.parse(raw)?.state?.[key]
      if (val !== undefined) return val as T
    }
  } catch {
    // ignore JSON parse error
  }
  return fallback
}

export function isZAnatomySystemVisible(
  visibleSystems: Record<string, boolean>,
  group: { id: string; name: string }
): boolean {
  if (visibleSystems[group.id] !== undefined) return visibleSystems[group.id]
  return isZAnatomyGroupVisibleByDefault(group)
}

interface ZAnatomyState {
  visibleSystems: Record<string, boolean>
  chunkMode: ChunkMode
  colorMode: ColorMode
  customPalette: Record<number, string>
  hideUnavailable: boolean
  editChunkMode: boolean
  eyeTracking: boolean
  chunkVersion: number

  toggleSystem: (systemId: string, forceValue?: boolean) => void
  setChunkMode: (mode: ChunkMode) => void
  setColorMode: (mode: ColorMode) => void
  setCustomTagColor: (tagId: number, hex: string) => void
  resetCustomPalette: () => void
  setHideUnavailable: (hide: boolean) => void
  setEditChunkMode: (val: boolean) => void
  setEyeTracking: (val: boolean) => void
  bumpChunkVersion: () => void
}

function syncSourceState(state: Pick<ZAnatomyState, 'visibleSystems' | 'chunkMode'>) {
  updateEntitySourceState('zanatomy', {
    isGroupVisible: (group) => isZAnatomySystemVisible(state.visibleSystems, group),
    includeDetail: state.chunkMode === 'anatomical'
  })
}

function syncSourcePalette(state: Pick<ZAnatomyState, 'colorMode' | 'customPalette'>) {
  updateEntitySourcePalette('zanatomy', resolveZAnatomyPalette(state.colorMode, state.customPalette))
}

export const useZAnatomyStore = create<ZAnatomyState>()(
  persist(
    (set, get) => ({
      visibleSystems: readLegacySetting<Record<string, boolean>>('visibleSystems', {}),
      chunkMode: readLegacySetting<ChunkMode>('chunkMode', 'core'),
      colorMode: readLegacySetting<ColorMode>('colorMode', 'natural'),
      customPalette: {},
      hideUnavailable: false,
      editChunkMode: false,
      eyeTracking: false,
      chunkVersion: 0,

      toggleSystem: (systemId, forceValue) => {
        const current = get()
        const sysGroup = zanatomyGroups.find(s => s.id === systemId)
        const prevVisible = sysGroup
          ? isZAnatomySystemVisible(current.visibleSystems, sysGroup)
          : Boolean(current.visibleSystems[systemId])
        const nextVisible = forceValue !== undefined ? forceValue : !prevVisible

        // When turning a system back on, clear individual hidden IDs inside it
        if (nextVisible && sysGroup) {
          const coreHidden = useStore.getState().hiddenNodeIds
          if (coreHidden.length > 0) {
            const sysIds = new Set<string>()
            const gather = (n: { id: string; children?: { id: string; children?: unknown[] }[] }) => {
              sysIds.add(n.id)
              n.children?.forEach(c => gather(c as { id: string; children?: { id: string; children?: unknown[] }[] }))
            }
            gather(sysGroup)
            const nextHidden = coreHidden.filter(id => !sysIds.has(id))
            if (nextHidden.length !== coreHidden.length) {
              useStore.getState().setHiddenNodeIds(nextHidden)
            }
          }
        }

        const nextSystems = { ...current.visibleSystems, [systemId]: nextVisible }
        set({ visibleSystems: nextSystems })
        syncSourceState({ visibleSystems: nextSystems, chunkMode: current.chunkMode })
      },

      setChunkMode: (chunkMode) => {
        set({ chunkMode })
        syncSourceState({ visibleSystems: get().visibleSystems, chunkMode })
      },

      setColorMode: (colorMode) => {
        set({ colorMode })
        syncSourcePalette({ colorMode, customPalette: get().customPalette })
      },

      setCustomTagColor: (tagId, hex) => {
        const customPalette = { ...get().customPalette, [tagId]: hex }
        set({ customPalette, colorMode: 'custom' })
        syncSourcePalette({ colorMode: 'custom', customPalette })
      },

      resetCustomPalette: () => {
        set({ customPalette: {}, colorMode: 'natural' })
        syncSourcePalette({ colorMode: 'natural', customPalette: {} })
      },

      setHideUnavailable: (hideUnavailable) => set({ hideUnavailable }),

      setEditChunkMode: (editChunkMode) => {
        set({ editChunkMode })
        useEntityRegistry.getState().setAllowUnloadedToggle(editChunkMode)
      },

      setEyeTracking: (eyeTracking) => set({ eyeTracking }),

      bumpChunkVersion: () => set((state) => ({ chunkVersion: state.chunkVersion + 1 }))
    }),
    {
      name: '3dns:zanatomy',
      partialize: (state) => ({
        visibleSystems: state.visibleSystems,
        chunkMode: state.chunkMode,
        colorMode: state.colorMode,
        hideUnavailable: state.hideUnavailable,
        editChunkMode: state.editChunkMode,
        eyeTracking: state.eyeTracking
      }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          useEntityRegistry.getState().setAllowUnloadedToggle(state.editChunkMode)
          syncSourceState(state)
          syncSourcePalette(state)
        }
      }
    }
  )
)
