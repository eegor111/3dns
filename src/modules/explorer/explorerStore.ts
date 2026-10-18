import { create } from 'zustand'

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
