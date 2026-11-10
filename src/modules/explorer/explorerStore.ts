import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/**
 * Explorer-local state. Not persisted.
 *
 * Solo has exactly one chance to revert:
 * - The first solo (from a non-soloed state) records what it changed, so unsolo
 *   can put the previous visibility back.
 * - Soloing another branch while already soloed replaces the solo and drops that
 *   record; unsolo then shows everything.
 */
interface ExplorerState {
  soloTargetId: string | null
  canRevertSolo: boolean
  /** Ids that the first solo hid and that were visible before it */
  soloAddedIds: string[]
  /** Ids that the first solo un-hid and that were hidden before it */
  soloRemovedIds: string[]
  /**
   * Rows highlighted while a structure inside a closed folder is hovered in 3D:
   * the nearest folder that has a row in the tree, plus its parent folders
   */
  hoverTrailIds: string[]
}

export const useExplorerStore = create<ExplorerState>(() => ({
  soloTargetId: null,
  canRevertSolo: false,
  soloAddedIds: [],
  soloRemovedIds: [],
  hoverTrailIds: []
}))

/** Explorer preferences (persisted) */
interface ExplorerPrefs {
  /** How long the pointer rests on a row before the 3D x-ray isolates it (ms) */
  hoverRestMs: number
}

export const useExplorerPrefs = create<ExplorerPrefs>()(
  persist(() => ({ hoverRestMs: 150 }), { name: '3dns:explorer' })
)
