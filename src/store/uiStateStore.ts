import { useCallback } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface UIStateStore {
  values: Record<string, unknown>
  setValue: (key: string, value: unknown) => void
  removeValue: (key: string) => void
}

/**
 * Shared auto-persisted UI state bag (`3dns:ui`).
 * UI preferences (panel sub-tabs, collapsed sections, filter tabs) stored here
 * survive page reloads automatically without per-field store wiring.
 */
export const useUIStateStore = create<UIStateStore>()(
  persist(
    (set) => ({
      values: {},
      setValue: (key, value) =>
        set((state) => (
          Object.is(state.values[key], value)
            ? state
            : { values: { ...state.values, [key]: value } }
        )),
      removeValue: (key) =>
        set((state) => {
          if (!(key in state.values)) return state
          const next = { ...state.values }
          delete next[key]
          return { values: next }
        })
    }),
    { name: '3dns:ui' }
  )
)

/**
 * Drop-in replacement for React `useState` whose value persists automatically across reloads.
 * Use a namespaced key (e.g. `'threejs:panelTab'` or `'section:threejs.controls.mouse'`).
 */
export function usePersistedState<T>(
  key: string,
  defaultValue: T
): [T, (next: T | ((prev: T) => T)) => void] {
  const value = useUIStateStore((state) =>
    key in state.values ? (state.values[key] as T) : defaultValue
  )

  const setValue = useCallback(
    (next: T | ((prev: T) => T)) => {
      const store = useUIStateStore.getState()
      const prev = key in store.values ? (store.values[key] as T) : defaultValue
      const resolved = typeof next === 'function' ? (next as (p: T) => T)(prev) : next
      store.setValue(key, resolved)
    },
    [key, defaultValue]
  )

  return [value, setValue]
}
