import { useCallback } from 'react'
import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'

const safeStorage: StateStorage = {
  getItem: (name) => {
    try {
      return window.localStorage.getItem(name)
    } catch {
      return null
    }
  },
  setItem: (name, value) => {
    try {
      window.localStorage.setItem(name, value)
    } catch {
      // Storage can fail (private browsing, quota, blocked cookies); degrade to in-memory state.
    }
  },
  removeItem: (name) => {
    try {
      window.localStorage.removeItem(name)
    } catch {
      // Ignore storage failures.
    }
  }
}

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
    {
      name: '3dns:ui',
      storage: createJSONStorage(() => safeStorage)
    }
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
