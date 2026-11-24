import { BookOpen } from 'lucide-react'
import type { ExtensionSettingsSection } from '@core/types'
import { bind } from '@core/store'
import { useFipatStore } from './fipatStore'

export const fipatSettings: ExtensionSettingsSection = {
  id: 'fipat.terminology',
  label: 'Terminology (FIPAT)',
  icon: BookOpen,
  priority: 10,
  settings: [
    {
      kind: 'group',
      id: 'fipat-explorer',
      title: 'Explorer display',
      aside: 'UI filters only — FIPAT files stay unaltered',
      children: [
        {
          kind: 'toggle',
          id: 'hideCells',
          label: 'Hide cell & histology rows in TNA',
          description: 'Keeps the TNA tree focused on anatomical places; cell rows stay in the dataset',
          bind: bind(useFipatStore, 'hideCells', (v) => useFipatStore.getState().setHideCells(v))
        },
        {
          kind: 'toggle',
          id: 'hideGeneralTerms',
          label: 'Hide general vocabulary terms in TA2',
          description: 'Hides direction words, planes, lines, body positions, and movements',
          bind: bind(useFipatStore, 'hideGeneralTerms', (v) => useFipatStore.getState().setHideGeneralTerms(v))
        },
        {
          kind: 'toggle',
          id: 'dimUnmatched',
          label: 'Dim entries without a 3D mesh',
          description: 'Renders structures not yet linked to a loaded 3D mesh in muted text',
          bind: bind(useFipatStore, 'dimUnmatched', (v) => useFipatStore.getState().setDimUnmatched(v))
        },
        {
          kind: 'toggle',
          id: 'hideUnmatched',
          label: 'Hide entries without a 3D mesh',
          description: 'Shows only FIPAT structures that currently have a linked 3D mesh',
          bind: bind(useFipatStore, 'hideUnmatched', (v) => useFipatStore.getState().setHideUnmatched(v))
        }
      ]
    }
  ]
}
