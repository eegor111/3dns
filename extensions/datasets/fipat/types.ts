export type FipatNodeKind = 'structure' | 'cell' | 'term'

export interface FipatSynonyms {
  en?: string[]
  la?: string[]
}

export interface Ta2Node {
  id: string
  key: string
  kind: FipatNodeKind
  en: string
  enGb?: string
  la: string
  level?: string
  synonyms?: FipatSynonyms
  related?: string[]
  notes?: number[]
  sex?: string
  inconstant?: boolean
  disambiguation?: string
  children?: Ta2Node[]
}

export interface Ta2TreeFile {
  source: string
  licence: string
  licenceUrl: string
  attribution: string
  version: string
  roots: Ta2Node[]
  notes: Record<string, string>
}

export interface TnaNode {
  id: string
  uid: string
  key: string
  kind: FipatNodeKind
  en: string
  la: string
  synonyms?: FipatSynonyms
  crossRef?: boolean
  exemplar?: boolean
  paired?: boolean
  inconstant?: boolean
  fma?: string
  ta98?: string
  chapter?: string
  children?: TnaNode[]
}

export interface TnaTreeFile {
  source: string
  licence: string
  licenceUrl: string
  attribution: string
  version: string
  uidNote?: string
  roots: TnaNode[]
}

export interface AliasEntry {
  canonical: string
  match: string
}

export interface AliasesFile {
  about: string
  generatedFrom: string
  aliases: Record<string, AliasEntry>
}

export interface FipatBreadcrumbItem {
  id: string
  key: string
  label: string
}

export interface IndexedTa2Node {
  node: Ta2Node
  breadcrumbs: FipatBreadcrumbItem[]
  /** The children list this node sits in (for previous / next) */
  siblings: Ta2Node[]
}

export interface IndexedTnaNode {
  node: TnaNode
  breadcrumbs: FipatBreadcrumbItem[]
  /** The children list this node sits in (for previous / next) */
  siblings: TnaNode[]
}

export interface FipatResolvedRecord {
  /** Requested ID (normalized to canonical key, preserving .l/.r if present) */
  canonicalKey: string
  /** Base canonical key without .l/.r */
  baseKey: string
  /** Optional lateralization suffix */
  side: 'left' | 'right' | null
  /** Match grade if the input or counterpart was linked via crosswalk */
  crosswalkMatch?: string
  /** TNA primary entry (if present in TNA directly or via crosswalk) */
  tna?: IndexedTnaNode
  /** TA2 entry (if present in TA2 directly or via crosswalk) */
  ta2?: IndexedTa2Node
  /** Resolved TA2 explanatory note texts */
  notes: { number: number; text: string }[]
}
