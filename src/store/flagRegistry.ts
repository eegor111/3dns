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
  exportContributionPayload: () => { json: string; markdown: string }
}

const INITIAL_FLAGS: ReviewFlag[] = [
  {
    id: 'flag-initial-discrepancy-1',
    targetType: 'structure_mention',
    targetId: 'Internal carotid artery.l',
    targetLabel: 'Carotid sinus / Medullary cardiovascular centers',
    fieldPath: 'openstax_ap2e.passages[0].structuresMentioned[1]',
    sourceId: 'openstax_ap2e',
    sourceTitle: 'OpenStax A&P 2e §20.4',
    sourceUrl: 'https://openstax.org/books/anatomy-and-physiology-2e/pages/20-4-homeostatic-regulation-of-the-vascular-system',
    currentValue: 'Medulla oblongata.l',
    flagType: 'machine_discrepancy',
    issueCategory: 'resolution_mismatch',
    comment: 'Model A extracted specific nucleus (Nucleus ambiguus.l), whereas Model B extracted gross brainstem structure (Medulla oblongata.l). OpenStax text refers generally to "cardiovascular centers in the medulla".',
    proposedCorrection: 'Map to both gross Medulla oblongata.l and fine-grained Nucleus ambiguus.l / Solitary nucleus with explicit resolution tags.',
    citation: 'Dampney RAL (2016) Central neural control of circulation. Physiol Rev 96:345–403.',
    author: 'dual-machine-crosscheck (gemini-2.5-pro vs claude-3.7-sonnet)',
    status: 'open',
    createdAt: '2026-11-10T20:30:00Z'
  },
  {
    id: 'flag-initial-discrepancy-2',
    targetType: 'source_comparison',
    targetId: 'cardiovascular_center_resolution',
    targetLabel: 'Medullary Cardiovascular Centers granularity',
    fieldPath: 'comparison.openstax_vs_boundless',
    sourceId: 'openstax_vs_boundless',
    sourceTitle: 'OpenStax §20.4 vs Boundless Blood Vessels',
    sourceUrl: 'https://bio.libretexts.org/Bookshelves/Anatomy_and_Physiology/Boundless_Anatomy_and_Physiology',
    currentValue: 'OpenStax uses "cardiac centers" (cardioinhibitor/cardioaccelerator); Boundless specifies NTS & RVLM',
    flagType: 'machine_discrepancy',
    issueCategory: 'source_disagreement',
    comment: 'Textbooks disagree on anatomical resolution. OpenStax uses functional center names without distinguishing dorsal/ventrolateral nuclei, while Boundless names Solitary Tract Nucleus (NTS) and RVLM explicitly.',
    proposedCorrection: 'Provide cross-reference badge linking functional textbook centers with neuroanatomical nuclei.',
    citation: 'StatPearls NBK538172; Boundless Anatomy and Physiology (2022).',
    author: 'multi-source-crosscheck',
    status: 'open',
    createdAt: '2026-11-10T20:35:00Z'
  }
]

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
      name: '3dns-flag-registry'
    }
  )
)
