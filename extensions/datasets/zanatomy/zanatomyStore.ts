import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { EntityFile, EntitySourcePatch } from '@core/types'
import { updateEntitySource, useStore } from '@core/store'
import {
  collectDetailMeshIds,
  collectIds,
  isZAnatomyGroupVisibleByDefault,
  zanatomyGroupFiles,
  zanatomyGroups
} from './zanatomyData'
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

// --- What Z-Anatomy declares to Core (viewers only follow this; see EntitySourceRegistration) ---

/** GLB files to draw now: core file of every visible system, plus its detail file at Anatomical fidelity */
function filesFor(state: Pick<ZAnatomyState, 'visibleSystems' | 'chunkMode'>): EntityFile[] {
  const files: EntityFile[] = []
  for (const sys of zanatomyGroups) {
    if (!isZAnatomySystemVisible(state.visibleSystems, sys)) continue
    const urls = zanatomyGroupFiles[sys.id]
    if (urls?.core) files.push({ url: urls.core, entityId: sys.id })
    if (state.chunkMode === 'anatomical' && urls?.detail) files.push({ url: urls.detail, entityId: sys.id })
  }
  return files
}

/** Detail meshes are switched off at Core fidelity, and at any fidelity when their system ships no detail file */
function inactiveFor(state: Pick<ZAnatomyState, 'chunkMode'>): ReadonlySet<string> {
  if (state.chunkMode === 'core') return collectDetailMeshIds()
  return collectDetailMeshIds(zanatomyGroups.filter(sys => !zanatomyGroupFiles[sys.id]?.detail))
}

function vertexColorsFor(state: Pick<ZAnatomyState, 'colorMode' | 'customPalette'>): EntitySourcePatch['vertexColors'] {
  return { attribute: '_TISSUE_ID', table: resolveZAnatomyPalette(state.colorMode, state.customPalette) }
}

/** The chunk editor writes chunk_rules.json through the dev server, so it only exists in dev builds */
export const isEditingChunks = (state: Pick<ZAnatomyState, 'editChunkMode'>): boolean =>
  import.meta.env.DEV && state.editChunkMode

/** Everything Z-Anatomy declares, for registering on activate */
export function zanatomySourceState(state: ZAnatomyState): EntitySourcePatch {
  return {
    files: filesFor(state),
    inactiveIds: inactiveFor(state),
    inactiveTogglable: isEditingChunks(state),
    vertexColors: vertexColorsFor(state)
  }
}

const declare = (patch: EntitySourcePatch) => updateEntitySource('zanatomy', patch)

export const useZAnatomyStore = create<ZAnatomyState>()(
  persist(
    (set, get) => ({
      visibleSystems: readLegacySetting<Record<string, boolean>>('visibleSystems', {}),
      chunkMode: readLegacySetting<ChunkMode>('chunkMode', 'core'),
      colorMode: readLegacySetting<ColorMode>('colorMode', 'natural'),
      customPalette: {},
      hideUnavailable: false,
      editChunkMode: false,
      eyeTracking: true,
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
            const sysIds = new Set(collectIds(sysGroup))
            const nextHidden = coreHidden.filter(id => !sysIds.has(id))
            if (nextHidden.length !== coreHidden.length) {
              useStore.getState().setHiddenNodeIds(nextHidden)
            }
          }
        }

        const nextSystems = { ...current.visibleSystems, [systemId]: nextVisible }
        set({ visibleSystems: nextSystems })
        declare({ files: filesFor({ visibleSystems: nextSystems, chunkMode: current.chunkMode }) })
      },

      setChunkMode: (chunkMode) => {
        set({ chunkMode })
        declare({ files: filesFor({ visibleSystems: get().visibleSystems, chunkMode }), inactiveIds: inactiveFor({ chunkMode }) })
      },

      setColorMode: (colorMode) => {
        set({ colorMode })
        declare({ vertexColors: vertexColorsFor({ colorMode, customPalette: get().customPalette }) })
      },

      setCustomTagColor: (tagId, hex) => {
        const customPalette = { ...get().customPalette, [tagId]: hex }
        set({ customPalette, colorMode: 'custom' })
        declare({ vertexColors: vertexColorsFor({ colorMode: 'custom', customPalette }) })
      },

      resetCustomPalette: () => {
        set({ customPalette: {}, colorMode: 'natural' })
        declare({ vertexColors: vertexColorsFor({ colorMode: 'natural', customPalette: {} }) })
      },

      setHideUnavailable: (hideUnavailable) => set({ hideUnavailable }),

      setEditChunkMode: (editChunkMode) => {
        set({ editChunkMode })
        declare({ inactiveTogglable: isEditingChunks({ editChunkMode }) })
      },

      setEyeTracking: (eyeTracking) => set({ eyeTracking }),

      bumpChunkVersion: () => {
        set((state) => ({ chunkVersion: state.chunkVersion + 1 }))
        declare({ inactiveIds: inactiveFor(get()) })
      }
    }),
    {
      name: '3dns:zanatomy',
      // v2: default systems = everything except muscular; drop saved toggles once so they apply
      // v3: eye tracking on by default
      version: 3,
      migrate: (persisted, version) => {
        const state = (persisted ?? {}) as Partial<ZAnatomyState>
        if (version < 2) state.visibleSystems = {}
        if (version < 3) state.eyeTracking = true
        return state as ZAnatomyState
      },
      partialize: (state) => ({
        visibleSystems: state.visibleSystems,
        chunkMode: state.chunkMode,
        colorMode: state.colorMode,
        hideUnavailable: state.hideUnavailable,
        editChunkMode: state.editChunkMode,
        eyeTracking: state.eyeTracking
      })
      // No rehydrate sync: onActivate registers from the already-hydrated state (localStorage is synchronous)
    }
  )
)
