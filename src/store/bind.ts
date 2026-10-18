import type { StoreApi, UseBoundStore } from 'zustand'
import type { Binding, ValueSource } from '../types/settings'

/**
 * Connects one field of a Zustand store to a setting spec.
 *
 *   bind(useRenderStore, 'wireframeMode')                       // writes the field directly
 *   bind(useStore, 'chunkMode', (v) => useStore.getState().setChunkMode(v)) // goes through an action
 *
 * Pass a setter whenever the store's action does more than assign the field.
 */
export function bind<S extends object, K extends keyof S>(
  store: UseBoundStore<StoreApi<S>>,
  key: K,
  setter?: (value: S[K]) => void
): Binding<S[K]> {
  return {
    useValue: () => store((state) => state[key]),
    get: () => store.getState()[key],
    set: setter ?? ((value) => {
      const patch: Partial<S> = {}
      patch[key] = value
      store.setState(patch)
    })
  }
}

/** Read-only view of a store field, or of anything derived from the store state */
export function read<S extends object, T>(
  store: UseBoundStore<StoreApi<S>>,
  select: (state: S) => T
): ValueSource<T> {
  return {
    useValue: () => store(select),
    get: () => select(store.getState())
  }
}
