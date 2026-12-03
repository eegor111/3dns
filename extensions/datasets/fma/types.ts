/** Native FMA v5.1.0 class record from `public/data/fma/keys.json`. */
export interface FmaKeyRecord {
  en: string
  la?: string
  laAlt?: string[]
  synonyms?: string[]
  def?: string
  isA?: string[]
  lat?: 'left' | 'right'
  ta98?: string[]
  radlex?: string[]
  neurolex?: string[]
}

export interface FmaKeysFile {
  about: string
  source: string
  licence: string
  version: string
  keys: Record<string, FmaKeyRecord>
}

/** One canonical 1-hop statement from `public/data/fma/statements.tsv`. */
export interface FmaStatement {
  subject: string
  predicate: string
  object: string
  sourcePredicate: string
  knowledgeLevel: string
  source: string
}

/** Directed relation row rendered in `FmaCard`. */
export interface FmaRelationItem {
  targetId: string
  label: string
  sourcePredicate: string
  predicate: string
}

/** Supported Explorer arrangement modes for FMA trees. */
export type FmaArrangement = 'parts' | 'branches' | 'tributaries'

/** Child edge inside one FMA tree arrangement. */
export interface FmaTreeEdge {
  childId: string
  sourcePredicate: string
}
