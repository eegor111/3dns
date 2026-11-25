import React, { useEffect, useMemo } from 'react'
import { useEntityRegistry } from '@core/store'
import { Note } from '@core/ui'
import {
  formatFipatLabel,
  lookupFipatRecord,
  resolveFipatKeyForEntity,
  useFipatStore
} from './fipatStore'

function uniqueStrings(lists: (string[] | undefined)[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const list of lists) {
    if (!list) continue
    for (const item of list) {
      const trimmed = item.trim()
      const low = trimmed.toLowerCase()
      if (trimmed && !seen.has(low)) {
        seen.add(low)
        out.push(trimmed)
      }
    }
  }
  return out
}

const tagStyle: React.CSSProperties = {
  display: 'inline-block',
  fontSize: '11px',
  padding: '1px 6px',
  borderRadius: '3px',
  background: 'var(--bg-hover)',
  color: 'var(--text-secondary)',
  border: '1px solid var(--ui-border)'
}

const labelCellStyle: React.CSSProperties = {
  color: 'var(--text-secondary)',
  fontSize: '11.5px',
  whiteSpace: 'nowrap',
  paddingRight: '10px',
  verticalAlign: 'top'
}

const valueCellStyle: React.CSSProperties = {
  color: 'var(--text-primary)',
  fontSize: '12px',
  wordBreak: 'break-word'
}

/**
 * Inspector card for FIPAT anatomical terminology (TA2 & TNA).
 * Shows Latin name, English synonyms, official UIDs (plus FMA/TA98 where present),
 * TA2 explanatory notes, and CC BY-ND 4.0 credit.
 */
export const FipatCard: React.FC<{ entityId: string }> = ({ entityId }) => {
  const revision = useFipatStore(s => s.revision)
  const entityRev = useEntityRegistry(s => s.revision)
  const tnaStatus = useFipatStore(s => s.tnaStatus)
  const ta2Status = useFipatStore(s => s.ta2Status)
  const loadAll = useFipatStore(s => s.loadAll)

  const fipatKey = useMemo(() => {
    void entityRev
    return resolveFipatKeyForEntity(entityId)
  }, [entityId, entityRev])

  // Lazy-load both trees on first inspection of any FIPAT key so crosswalked counterparts appear too
  useEffect(() => {
    if (fipatKey) {
      void loadAll()
    }
  }, [fipatKey, loadAll])

  const record = useMemo(() => {
    void revision
    return fipatKey ? lookupFipatRecord(fipatKey) : null
  }, [fipatKey, revision])

  if (!fipatKey) return null

  const loadingAny = tnaStatus === 'loading' || ta2Status === 'loading'
  if (!record) {
    if (loadingAny || tnaStatus === 'idle' || ta2Status === 'idle') {
      return <Note>Loading FIPAT terminology…</Note>
    }
    return <Note>No FIPAT record found for {fipatKey}.</Note>
  }

  const primary = record.baseKey.startsWith('TNA:')
    ? (record.tna?.node ?? record.ta2?.node)
    : (record.ta2?.node ?? record.tna?.node)
  if (!primary) return null

  const tnaNode = record.tna?.node
  const ta2Node = record.ta2?.node

  const primaryEn = formatFipatLabel(primary.en)
  const primaryLa = primary.la

  const enSynonyms = uniqueStrings([
    tnaNode ? [tnaNode.en] : undefined,
    ta2Node ? [ta2Node.en] : undefined,
    ta2Node?.enGb ? [ta2Node.enGb] : undefined,
    tnaNode?.synonyms?.en,
    ta2Node?.synonyms?.en
  ]).filter(s => s.toLowerCase() !== primary.en.toLowerCase())

  const laSynonyms = uniqueStrings([
    tnaNode ? [tnaNode.la] : undefined,
    ta2Node ? [ta2Node.la] : undefined,
    tnaNode?.synonyms?.la,
    ta2Node?.synonyms?.la
  ]).filter(s => s.toLowerCase() !== primaryLa.toLowerCase())

  const tags: string[] = []
  if (record.side) tags.push(record.side === 'left' ? 'Left' : 'Right')
  if (tnaNode?.paired) tags.push('Paired')
  if (tnaNode?.inconstant || ta2Node?.inconstant) tags.push('Inconstant')
  if (ta2Node?.sex) tags.push(ta2Node.sex === 'm' ? 'Male' : ta2Node.sex === 'f' ? 'Female' : ta2Node.sex)
  if (primary.kind === 'cell') tags.push('Cell / histology')
  if (primary.kind === 'term') tags.push('General term')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {/* Official Latin + English */}
      <div>
        {primaryLa && (
          <div style={{ fontSize: '13px', fontStyle: 'italic', color: 'var(--text-primary)', fontWeight: 500 }}>
            {primaryLa}
          </div>
        )}
        <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
          {primaryEn}
        </div>
        {tags.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '6px' }}>
            {tags.map(tag => (
              <span key={tag} style={tagStyle}>{tag}</span>
            ))}
          </div>
        )}
      </div>

      {/* Synonyms & Official IDs */}
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <tbody>
          {enSynonyms.length > 0 && (
            <tr>
              <td style={labelCellStyle}>English syn.</td>
              <td style={valueCellStyle}>{enSynonyms.join('; ')}</td>
            </tr>
          )}
          {laSynonyms.length > 0 && (
            <tr>
              <td style={labelCellStyle}>Latin syn.</td>
              <td style={{ ...valueCellStyle, fontStyle: 'italic' }}>{laSynonyms.join('; ')}</td>
            </tr>
          )}
          <tr>
            <td style={labelCellStyle}>Canonical ID</td>
            <td style={{ ...valueCellStyle, fontFamily: 'var(--font-mono, monospace)', fontSize: '11.5px' }}>
              {record.canonicalKey}
            </td>
          </tr>
          {tnaNode && ta2Node && (
            <tr>
              <td style={labelCellStyle}>Also listed as</td>
              <td style={{ ...valueCellStyle, fontFamily: 'var(--font-mono, monospace)', fontSize: '11.5px' }}>
                {record.baseKey.startsWith('TNA:') ? ta2Node.id : tnaNode.uid}
                {record.crosswalkMatch ? ` (${record.crosswalkMatch})` : ''}
              </td>
            </tr>
          )}
          {tnaNode?.fma && (
            <tr>
              <td style={labelCellStyle}>FMA</td>
              <td style={{ ...valueCellStyle, fontFamily: 'var(--font-mono, monospace)', fontSize: '11.5px' }}>
                FMA:{tnaNode.fma}
              </td>
            </tr>
          )}
          {tnaNode?.ta98 && (
            <tr>
              <td style={labelCellStyle}>TA98</td>
              <td style={{ ...valueCellStyle, fontFamily: 'var(--font-mono, monospace)', fontSize: '11.5px' }}>
                {tnaNode.ta98}
              </td>
            </tr>
          )}
          {ta2Node?.disambiguation && (
            <tr>
              <td style={labelCellStyle}>Context</td>
              <td style={valueCellStyle}>{ta2Node.disambiguation}</td>
            </tr>
          )}
        </tbody>
      </table>

      {/* Official TA2 explanatory notes */}
      {record.notes.length > 0 && (
        <div
          style={{
            borderTop: '1px solid var(--ui-border)',
            paddingTop: '6px',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px'
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
            FIPAT {record.notes.length === 1 ? 'Note' : 'Notes'}
          </div>
          {record.notes.map(n => (
            <div key={n.number} style={{ fontSize: '11.5px', lineHeight: 1.45, color: 'var(--text-primary)' }}>
              <span style={{ color: 'var(--text-secondary)', marginRight: '4px' }}>[{n.number}]</span>
              {n.text}
            </div>
          ))}
        </div>
      )}

      {/* CC BY-ND 4.0 attribution */}
      <Note>
        Terminology by FIPAT / IFAA (TA2 v2.07 &amp; TNA, format-converted without modification),{' '}
        <a
          href="https://creativecommons.org/licenses/by-nd/4.0/"
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: 'var(--text-interactive)' }}
        >
          CC BY-ND 4.0
        </a>
        . TNA numeric IDs are IFAA persistent TAH UIDs.
      </Note>
    </div>
  )
}
