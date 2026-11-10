import { useEffect, useMemo } from 'react'
import { ExternalLink, CheckCircle2, AlertTriangle, ArrowRight } from 'lucide-react'
import { useTextbookStore } from './textbookStore'
import { useLayoutStore } from '../../store/layoutStore'
import { Note } from '../../components/controls'
import { FlagButton } from '../../components/FlagDialog'

export const TextbookInspectorCard = ({ entityId }: { entityId: string }) => {
  const load = useTextbookStore(s => s.load)
  const status = useTextbookStore(s => s.status)
  const bundle = useTextbookStore(s => s.bundle)
  const findPassageForEntity = useTextbookStore(s => s.findPassageForEntity)
  const selectPassage = useTextbookStore(s => s.selectPassage)
  const openDestination = useLayoutStore(s => s.openDestination)

  useEffect(() => {
    load()
  }, [load])

  const passage = useMemo(() => {
    return findPassageForEntity(entityId)
  }, [entityId, findPassageForEntity])

  if (status === 'loading' || status === 'idle') {
    return <Note>Loading textbook data…</Note>
  }

  if (status === 'error' || !bundle) {
    return <Note>Textbook data unavailable.</Note>
  }

  if (!passage) {
    return null
  }

  const mention = passage.structuresMentioned.find(
    m => m.entityId.toLowerCase() === entityId.toLowerCase()
  ) || passage.structuresMentioned[0]

  const fragment = passage.fragment || passage.text
  const isFlagged = passage.crossCheck.status === 'flagged' || passage.crossCheck.status === 'disagreement' || mention?.crossCheck.status === 'disagreement'

  const handleReadMore = () => {
    selectPassage(passage.id)
    openDestination('textbook-reader')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {/* Chapter & Section Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-secondary)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span>OpenStax A&P 2e · §{bundle.section}</span>
          <FlagButton
            targetType="structure_mention"
            targetId={entityId}
            targetLabel={mention?.entityName || entityId}
            sourceId="openstax_ap2e"
            sourceTitle={`OpenStax A&P 2e §${bundle.section}`}
            sourceUrl={passage.source.url}
            currentValue={fragment}
            buttonStyle="icon"
          />
        </div>
        <a
          href={passage.source.url}
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: 'var(--text-interactive)', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '3px' }}
          onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
          onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
          title="Open original textbook section"
        >
          <span>Section {bundle.section}</span>
          <ExternalLink size={10} />
        </a>
      </div>

      {/* Relevant Fragment Quote */}
      <blockquote
        style={{
          margin: 0,
          padding: '6px 10px',
          borderLeft: '3px solid var(--accent-active)',
          backgroundColor: 'color-mix(in srgb, var(--accent-active) 8%, transparent)',
          borderRadius: '0 4px 4px 0',
          fontSize: '12px',
          lineHeight: 1.5,
          color: 'var(--text-primary)',
          fontStyle: 'normal'
        }}
      >
        &ldquo;{fragment}&rdquo;
      </blockquote>

      {/* Machine Cross-Check Status */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          fontSize: '11px',
          padding: '4px 8px',
          borderRadius: '3px',
          backgroundColor: isFlagged
            ? 'color-mix(in srgb, var(--accent-alert) 12%, transparent)'
            : 'color-mix(in srgb, var(--accent-success) 10%, transparent)',
          color: isFlagged ? 'var(--accent-alert)' : 'var(--accent-success)'
        }}
      >
        {isFlagged ? <AlertTriangle size={12} /> : <CheckCircle2 size={12} />}
        <span>
          {isFlagged
            ? 'Cross-check: Coarse vs fine mapping flagged for review'
            : 'Machine cross-check: 2 models agreed'}
        </span>
      </div>

      {/* Read More Action */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '2px' }}>
        <button
          type="button"
          onClick={handleReadMore}
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            cursor: 'pointer',
            fontSize: '12px',
            fontWeight: 600,
            color: 'var(--text-interactive)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px'
          }}
          onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
          onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
        >
          <span>Read more in textbook section</span>
          <ArrowRight size={13} />
        </button>

        <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
          {bundle.license}
        </span>
      </div>
    </div>
  )
}
