import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ExtensionTree, ExtensionTreeItem } from '../../types/engine'

export const ANATOMY_TREE_ID = 'anatomy'

const EMPTY_IDS: string[] = []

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
  activeTreeId: string
  expandedByTree: Record<string, string[]>
  loadedTrees: Record<string, ExtensionTreeItem[]>
  loadingTrees: Record<string, boolean>
  treeErrors: Record<string, string>
  loadedChildren: Record<string, ExtensionTreeItem[]>
  loadingChildren: Record<string, boolean>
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

  setActiveTreeId: (treeId: string) => void
  toggleTreeNodeExpansion: (treeId: string, itemId: string) => void
  setTreeExpandedIds: (treeId: string, ids: string[]) => void
  loadTree: (tree: ExtensionTree) => Promise<void>
  loadItemChildren: (treeId: string, item: ExtensionTreeItem) => Promise<void>
}

export const useExplorerStore = create<ExplorerState>((set, get) => ({
  activeTreeId: ANATOMY_TREE_ID,
  expandedByTree: {},
  loadedTrees: {},
  loadingTrees: {},
  treeErrors: {},
  loadedChildren: {},
  loadingChildren: {},
  soloTargetId: null,
  canRevertSolo: false,
  soloAddedIds: [],
  soloRemovedIds: [],
  hoverTrailIds: [],

  setActiveTreeId: (treeId) => set({ activeTreeId: treeId }),
  toggleTreeNodeExpansion: (treeId, itemId) => set((state) => {
    const current = state.expandedByTree[treeId] ?? EMPTY_IDS
    const next = new Set(current)
    if (next.has(itemId)) next.delete(itemId)
    else next.add(itemId)
    return { expandedByTree: { ...state.expandedByTree, [treeId]: Array.from(next) } }
  }),
  setTreeExpandedIds: (treeId, ids) => set((state) => ({
    expandedByTree: { ...state.expandedByTree, [treeId]: ids }
  })),
  loadTree: async (tree) => {
    if (!tree.load) return
    const state = get()
    if (state.loadedTrees[tree.id] || state.loadingTrees[tree.id]) return
    set((s) => ({
      loadingTrees: { ...s.loadingTrees, [tree.id]: true },
      treeErrors: Object.fromEntries(Object.entries(s.treeErrors).filter(([k]) => k !== tree.id))
    }))
    try {
      const items = await tree.load()
      set((s) => ({
        loadedTrees: { ...s.loadedTrees, [tree.id]: items },
        loadingTrees: { ...s.loadingTrees, [tree.id]: false }
      }))
    } catch (err) {
      set((s) => ({
        loadingTrees: { ...s.loadingTrees, [tree.id]: false },
        treeErrors: { ...s.treeErrors, [tree.id]: err instanceof Error ? err.message : 'Failed to load tree' }
      }))
    }
  },
  loadItemChildren: async (treeId, item) => {
    if (!item.loadChildren) return
    const cacheKey = `${treeId}:${item.id}`
    const state = get()
    if (state.loadedChildren[cacheKey] || state.loadingChildren[cacheKey]) return
    set((s) => ({ loadingChildren: { ...s.loadingChildren, [cacheKey]: true } }))
    try {
      const children = await item.loadChildren()
      set((s) => ({
        loadedChildren: { ...s.loadedChildren, [cacheKey]: children },
        loadingChildren: { ...s.loadingChildren, [cacheKey]: false }
      }))
    } catch {
      set((s) => ({ loadingChildren: { ...s.loadingChildren, [cacheKey]: false } }))
    }
  }
}))

/** Explorer preferences (persisted) */
interface ExplorerPrefs {
  /** How long the pointer rests on a row before the 3D x-ray isolates it (ms) */
  hoverRestMs: number
}

export const useExplorerPrefs = create<ExplorerPrefs>()(
  persist(() => ({ hoverRestMs: 150 }), { name: '3dns:explorer' })
)
