import { useMemo, useState } from 'react'
import { Flag, X, Check, AlertTriangle } from 'lucide-react'
import { useFlagRegistry } from '../store/flagRegistry'
import type { FlagTargetType, IssueCategory, NewFlagInput } from '../types/flag'

export interface FlagButtonProps {
  targetType: FlagTargetType
  targetId: string
  targetLabel?: string
  fieldPath?: string
  sourceId?: string
  sourceTitle?: string
  sourceUrl?: string
  currentValue?: string
  buttonStyle?: 'pill' | 'icon' | 'link'
}

export const FlagButton = ({
  targetType,
  targetId,
  targetLabel,
  fieldPath,
  sourceId,
  sourceTitle,
  sourceUrl,
  currentValue,
  buttonStyle = 'pill'
}: FlagButtonProps) => {
  const [isOpen, setIsOpen] = useState(false)
  const [issueCategory, setIssueCategory] = useState<IssueCategory>('incorrect_mapping')
  const [comment, setComment] = useState('')
  const [proposedCorrection, setProposedCorrection] = useState('')
  const [citation, setCitation] = useState('')
  const [author, setAuthor] = useState('')
  const [submitted, setSubmitted] = useState(false)

  const addFlag = useFlagRegistry(s => s.addFlag)
  // Select the stable `flags` array, then filter. Selecting getFlagsForTarget(...) directly returned a
  // new array on every render, which made React re-render forever ("Maximum update depth exceeded").
  const flags = useFlagRegistry(s => s.flags)
  const existingFlags = useMemo(
    () => useFlagRegistry.getState().getFlagsForTarget(targetId),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recompute when the flag list changes
    [flags, targetId]
  )
  const openFlagsCount = existingFlags.filter(f => f.status === 'open').length

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!comment.trim()) return

    const input: NewFlagInput = {
      targetType,
      targetId,
      targetLabel: targetLabel || targetId,
      fieldPath,
      sourceId,
      sourceTitle,
      sourceUrl,
      currentValue,
      flagType: 'community_flag',
      issueCategory,
      comment: comment.trim(),
      proposedCorrection: proposedCorrection.trim() || undefined,
      citation: citation.trim() || undefined,
      author: author.trim() || undefined
    }

    addFlag(input)
    setSubmitted(true)
    setTimeout(() => {
      setSubmitted(false)
      setIsOpen(false)
      setComment('')
      setProposedCorrection('')
      setCitation('')
    }, 1200)
  }

  return (
    <>
      {buttonStyle === 'pill' && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            setIsOpen(true)
          }}
          title={openFlagsCount > 0 ? `${openFlagsCount} open flag(s) on this item` : 'Flag this field for community review'}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '2px 6px',
            borderRadius: '4px',
            border: openFlagsCount > 0 ? '1px solid var(--accent-alert)' : '1px solid var(--ui-border)',
            backgroundColor: openFlagsCount > 0 ? 'color-mix(in srgb, var(--accent-alert) 12%, transparent)' : 'var(--bg-elevated)',
            color: openFlagsCount > 0 ? 'var(--accent-alert)' : 'var(--text-secondary)',
            fontSize: '11px',
            cursor: 'pointer',
            transition: 'all 0.15s ease'
          }}
        >
          <Flag size={10} />
          <span>{openFlagsCount > 0 ? `Flagged (${openFlagsCount})` : 'This looks wrong'}</span>
        </button>
      )}

      {buttonStyle === 'icon' && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            setIsOpen(true)
          }}
          title="Flag this item for community review"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '4px',
            borderRadius: '4px',
            border: 'none',
            backgroundColor: 'transparent',
            color: openFlagsCount > 0 ? 'var(--accent-alert)' : 'var(--text-secondary)',
            cursor: 'pointer'
          }}
        >
          <Flag size={12} />
        </button>
      )}

      {buttonStyle === 'link' && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            setIsOpen(true)
          }}
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--text-interactive)',
            fontSize: '11px',
            padding: 0,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '3px'
          }}
        >
          <Flag size={10} />
          <span>Report error</span>
        </button>
      )}

      {isOpen && (
        <div
          onClick={(e) => {
            e.stopPropagation()
            setIsOpen(false)
          }}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'var(--ui-backdrop, rgba(0, 0, 0, 0.6))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000,
            padding: '16px'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '480px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--ui-border)',
              borderRadius: '8px',
              boxShadow: '0 12px 32px var(--ui-shadow)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden'
            }}
          >
            {/* Header */}
            <div
              style={{
                padding: '12px 16px',
                borderBottom: '1px solid var(--ui-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: 'var(--bg-shell)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Flag size={14} color="var(--accent-alert)" />
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Flag for Community Review
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  padding: '4px'
                }}
              >
                <X size={14} />
              </button>
            </div>

            {/* Body */}
            {submitted ? (
              <div style={{ padding: '32px 24px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                <Check size={28} color="var(--accent-success)" />
                <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Flag submitted to community queue
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  Thank you! Contributions will be compiled for open review.
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {/* Target context banner */}
                <div
                  style={{
                    padding: '8px 10px',
                    backgroundColor: 'var(--bg-shell)',
                    borderRadius: '4px',
                    border: '1px solid var(--ui-border)',
                    fontSize: '11.5px',
                    color: 'var(--text-secondary)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px'
                  }}
                >
                  <div>
                    <strong style={{ color: 'var(--text-primary)' }}>Target: </strong>
                    {targetLabel || targetId}
                  </div>
                  {sourceTitle && (
                    <div>
                      <strong>Source: </strong>
                      {sourceTitle}
                    </div>
                  )}
                  {currentValue && (
                    <div>
                      <strong>Current claim/mapping: </strong>
                      <code style={{ fontSize: '11px', color: 'var(--text-primary)' }}>{currentValue}</code>
                    </div>
                  )}
                </div>

                {/* Issue category */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-primary)' }}>
                    What looks wrong?
                  </label>
                  <select
                    value={issueCategory}
                    onChange={(e) => setIssueCategory(e.target.value as IssueCategory)}
                    style={{
                      background: 'var(--bg-input)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--ui-border-input)',
                      borderRadius: '4px',
                      padding: '6px 8px',
                      fontSize: '12px'
                    }}
                  >
                    <option value="incorrect_mapping">Incorrect structure mapping</option>
                    <option value="source_disagreement">Disagreement between literature sources</option>
                    <option value="factual_error">Factual or physiological error</option>
                    <option value="missing_detail">Missing critical pathway or nucleus</option>
                    <option value="resolution_mismatch">Resolution mismatch (gross vs nuclei)</option>
                    <option value="other">Other issue</option>
                  </select>
                </div>

                {/* Rationale / Note */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-primary)' }}>
                    Explanation / What looks incorrect *
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Describe why this looks wrong or what the correct relationship should be..."
                    style={{
                      background: 'var(--bg-input)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--ui-border-input)',
                      borderRadius: '4px',
                      padding: '8px',
                      fontSize: '12px',
                      fontFamily: 'inherit',
                      resize: 'vertical'
                    }}
                  />
                </div>

                {/* Proposed correction */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-primary)' }}>
                    Proposed correction (optional)
                  </label>
                  <input
                    type="text"
                    value={proposedCorrection}
                    onChange={(e) => setProposedCorrection(e.target.value)}
                    placeholder="e.g. Map to Solitary nucleus (NTS) instead of gross medulla"
                    style={{
                      background: 'var(--bg-input)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--ui-border-input)',
                      borderRadius: '4px',
                      padding: '6px 8px',
                      fontSize: '12px'
                    }}
                  />
                </div>

                {/* Citation */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-primary)' }}>
                    Supporting citation or DOI (optional)
                  </label>
                  <input
                    type="text"
                    value={citation}
                    onChange={(e) => setCitation(e.target.value)}
                    placeholder="e.g. Dampney 2016, Physiol Rev 96:345"
                    style={{
                      background: 'var(--bg-input)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--ui-border-input)',
                      borderRadius: '4px',
                      padding: '6px 8px',
                      fontSize: '12px'
                    }}
                  />
                </div>

                {/* Contributor name */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-primary)' }}>
                    Your name or handle (optional)
                  </label>
                  <input
                    type="text"
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    placeholder="e.g. neuro_student or anonymous"
                    style={{
                      background: 'var(--bg-input)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--ui-border-input)',
                      borderRadius: '4px',
                      padding: '6px 8px',
                      fontSize: '12px'
                    }}
                  />
                </div>

                {/* Footer Buttons */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    style={{
                      background: 'transparent',
                      color: 'var(--text-secondary)',
                      border: '1px solid var(--ui-border)',
                      borderRadius: '4px',
                      padding: '6px 12px',
                      fontSize: '12px',
                      cursor: 'pointer'
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    style={{
                      background: 'var(--accent-alert)',
                      color: 'var(--text-on-accent)',
                      border: 'none',
                      borderRadius: '4px',
                      padding: '6px 14px',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <AlertTriangle size={12} />
                    <span>Submit Flag</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  )
}
