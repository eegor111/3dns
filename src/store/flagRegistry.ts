import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ReviewFlag, NewFlagInput } from '../types/flag'

interface FlagRegistryState {
  flags: ReviewFlag[]

  addFlag: (input: NewFlagInput) => ReviewFlag
  resolveFlag: (id: string) => void
  reopenFlag: (id: string) => void
  removeFlag: (id: string) => void
  getFlagsForTarget: (targetId: string) => ReviewFlag[]
  getFlagsForSource: (sourceId: string) => ReviewFlag[]
  getOpenFlagsCount: () => number
  importMachineFlags: (
    incoming: Array<Omit<ReviewFlag, 'createdAt' | 'status'> & Partial<Pick<ReviewFlag, 'createdAt' | 'status'>>>
  ) => number
  exportContributionPayload: () => { json: string; markdown: string }
}

const INITIAL_FLAGS: ReviewFlag[] = []

export const useFlagRegistry = create<FlagRegistryState>()(
  persist(
    (set, get) => ({
      flags: INITIAL_FLAGS,

      addFlag: (input: NewFlagInput) => {
        const newFlag: ReviewFlag = {
          id: `flag_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          targetType: input.targetType,
          targetId: input.targetId,
          targetLabel: input.targetLabel,
          fieldPath: input.fieldPath,
          sourceId: input.sourceId,
          sourceTitle: input.sourceTitle,
          sourceUrl: input.sourceUrl,
          currentValue: input.currentValue,
          flagType: input.flagType || 'community_flag',
          issueCategory: input.issueCategory,
          comment: input.comment,
          proposedCorrection: input.proposedCorrection,
          citation: input.citation,
          author: input.author || 'Community Contributor',
          status: 'open',
          createdAt: new Date().toISOString(),
          metadata: input.metadata
        }

        set(state => ({
          flags: [newFlag, ...state.flags]
        }))

        return newFlag
      },

      resolveFlag: (id: string) => {
        set(state => ({
          flags: state.flags.map(f =>
            f.id === id ? { ...f, status: 'resolved', resolvedAt: new Date().toISOString() } : f
          )
        }))
      },

      reopenFlag: (id: string) => {
        set(state => ({
          flags: state.flags.map(f =>
            f.id === id ? { ...f, status: 'open', resolvedAt: undefined } : f
          )
        }))
      },

      removeFlag: (id: string) => {
        set(state => ({
          flags: state.flags.filter(f => f.id !== id)
        }))
      },

      getFlagsForTarget: (targetId: string) => {
        if (!targetId) return []
        const clean = targetId.trim().toLowerCase()
        return get().flags.filter(
          f => f.targetId.toLowerCase() === clean || f.targetLabel?.toLowerCase().includes(clean)
        )
      },

      getFlagsForSource: (sourceId: string) => {
        if (!sourceId) return []
        return get().flags.filter(f => f.sourceId === sourceId)
      },

      getOpenFlagsCount: () => {
        return get().flags.filter(f => f.status === 'open').length
      },

      importMachineFlags: (incoming) => {
        if (!incoming || incoming.length === 0) return 0
        const existing = get().flags
        const knownIds = new Set(existing.map(f => f.id))
        const knownKeys = new Set(
          existing.map(f => `${f.flagType}:${f.sourceId ?? ''}:${f.targetId}:${f.issueCategory}`)
        )
        const now = new Date().toISOString()
        const toAdd: ReviewFlag[] = []

        for (const item of incoming) {
          const dedupKey = `${item.flagType}:${item.sourceId ?? ''}:${item.targetId}:${item.issueCategory}`
          if ((item.id && knownIds.has(item.id)) || knownKeys.has(dedupKey)) continue
          const full: ReviewFlag = {
            ...item,
            id: item.id || `flag_machine_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            status: item.status ?? 'open',
            createdAt: item.createdAt ?? now
          }
          knownIds.add(full.id)
          knownKeys.add(dedupKey)
          toAdd.push(full)
        }

        if (toAdd.length > 0) {
          set(state => ({ flags: [...toAdd, ...state.flags] }))
        }
        return toAdd.length
      },

      exportContributionPayload: () => {
        const { flags } = get()
        const json = JSON.stringify(flags, null, 2)
        const openFlags = flags.filter(f => f.status === 'open')

        const markdownLines = [
          '# 3DNS Community Review & Flag Submission',
          '',
          `Generated: ${new Date().toISOString()}`,
          `Total flags: ${flags.length} (${openFlags.length} open)`,
          '',
          '## Open Flags for Review',
          ''
        ]

        for (const flag of openFlags) {
          markdownLines.push(`### [${flag.flagType}] ${flag.targetLabel || flag.targetId}`)
          markdownLines.push(`- **Issue:** ${flag.issueCategory}`)
          markdownLines.push(`- **Source:** [${flag.sourceTitle || flag.sourceId || 'Unknown'}](${flag.sourceUrl || '#'})`)
          if (flag.currentValue) markdownLines.push(`- **Current Value:** \`${flag.currentValue}\``)
          markdownLines.push(`- **Note:** ${flag.comment}`)
          if (flag.proposedCorrection) markdownLines.push(`- **Proposed Correction:** ${flag.proposedCorrection}`)
          if (flag.citation) markdownLines.push(`- **Citation:** ${flag.citation}`)
          markdownLines.push(`- **Reported By:** ${flag.author || 'Anonymous'} at ${flag.createdAt}`)
          markdownLines.push('')
        }

        return {
          json,
          markdown: markdownLines.join('\n')
        }
      }
    }),
    {
      name: '3dns-flag-registry',
      partialize: (state) => ({
        // Keep generated untouched machine flags in memory only; persist community input and machine resolutions.
        flags: state.flags.filter(
          f => f.flagType !== 'machine_discrepancy' || f.status !== 'open'
        )
      })
    }
  )
)
