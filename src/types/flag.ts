/**
 * Domain-blind community and machine review flag definitions.
 *
 * Core remains domain-agnostic: targets are generic entities, fields, or records,
 * and review flags represent annotations, disputes, or suggested corrections.
 */

export type FlagTargetType =
  | 'entity'
  | 'passage'
  | 'structure_mention'
  | 'reflex_arc'
  | 'source_comparison'
  | 'parameter'
  | 'other'

export type FlagType = 'machine_discrepancy' | 'community_flag'

export type IssueCategory =
  | 'incorrect_mapping'
  | 'source_disagreement'
  | 'factual_error'
  | 'missing_detail'
  | 'resolution_mismatch'
  | 'other'

export type FlagStatus = 'open' | 'under_review' | 'resolved'

export interface ReviewFlag {
  id: string
  targetType: FlagTargetType
  targetId: string
  targetLabel?: string
  fieldPath?: string
  sourceId?: string
  sourceTitle?: string
  sourceUrl?: string
  currentValue?: string
  flagType: FlagType
  issueCategory: IssueCategory
  comment: string
  proposedCorrection?: string
  citation?: string
  author?: string
  status: FlagStatus
  createdAt: string
  resolvedAt?: string
  metadata?: Record<string, unknown>
}

export interface NewFlagInput {
  targetType: FlagTargetType
  targetId: string
  targetLabel?: string
  fieldPath?: string
  sourceId?: string
  sourceTitle?: string
  sourceUrl?: string
  currentValue?: string
  flagType?: FlagType
  issueCategory: IssueCategory
  comment: string
  proposedCorrection?: string
  citation?: string
  author?: string
  metadata?: Record<string, unknown>
}
