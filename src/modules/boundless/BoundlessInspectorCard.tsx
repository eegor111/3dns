import { useEffect } from 'react'
import { BookOpen, ExternalLink, ShieldCheck } from 'lucide-react'
import { useBoundlessStore } from './boundlessStore'
import { useStore } from '../../store/useStore'
import { FlagButton } from '../../components/FlagDialog'

export const BoundlessInspectorCard = () => {
  const selectedNodeId = useStore(s => s.selectedNodeId)
  const load = useBoundlessStore(s => s.load)
  const status = useBoundlessStore(s => s.status)
  const book = useBoundlessStore(s => s.book)
  const findPassageForEntity = useBoundlessStore(s => s.findPassageForEntity)

  useEffect(() => {
    load()
  }, [load])

  if (!selectedNodeId || status !== 'ready' || !book) {
    return null
  }

  const passage = findPassageForEntity(selectedNodeId)
  if (!passage) return null

  const mention = passage.structuresMentioned.find(
    m => m.entityId.toLowerCase() === selectedNodeId.toLowerCase()
  ) || passage.structuresMentioned[0]

  return (
    <div
      style={{
        padding: '12px 14px',
        borderRadius: '6px',
        border: '1px solid var(--ui-border)',
        backgroundColor: 'var(--bg-elevated)',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        fontSize: '12px',
        marginTop: '8px'
      }}
    >
      {/* Source & Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <BookOpen size={13} color="var(--accent-active)" />
          <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
            Boundless A&amp;P §{passage.source.section}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span
            style={{
              fontSize: '10px',
              padding: '1px 5px',
              borderRadius: '3px',
              backgroundColor: 'color-mix(in srgb, var(--accent-success) 15%, transparent)',
              color: 'var(--accent-success)',
              display: 'flex',
              alignItems: 'center',
              gap: '3px'
            }}
            title="Extraction cross-checked across AI models"
          >
            <ShieldCheck size={10} />
            <span>Cross-Checked</span>
          </span>

          <FlagButton
            targetType="structure_mention"
            targetId={mention?.entityId || selectedNodeId}
            targetLabel={mention?.entityName || selectedNodeId}
            sourceId="boundless_ap"
            sourceTitle={`Boundless A&P §${passage.source.section}`}
            sourceUrl={passage.source.url}
            currentValue={passage.fragment || passage.text.slice(0, 100)}
            buttonStyle="icon"
          />
        </div>
      </div>

      {/* Relevant Fragment */}
      <p style={{ margin: 0, color: 'var(--text-primary)', lineHeight: 1.5, fontSize: '11.5px' }}>
        &ldquo;{passage.fragment || passage.text}&rdquo;
      </p>

      {/* Role and Mentioned Term */}
      {mention && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-secondary)' }}>
          <span>
            Identified as: <strong style={{ color: 'var(--text-primary)' }}>{mention.term}</strong>
            {mention.role && <span> ({mention.role})</span>}
          </span>
        </div>
      )}

      {/* Footer Attribution & Link */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderTop: '1px solid var(--ui-border)',
          paddingTop: '6px',
          marginTop: '2px',
          fontSize: '10.5px',
          color: 'var(--text-secondary)'
        }}
      >
        <span>CC BY-SA 4.0 &bull; Boundless / LibreTexts</span>

        <a
          href={passage.source.url}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            color: 'var(--text-interactive)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '3px',
            textDecoration: 'none'
          }}
          onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
          onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
        >
          <span>Source</span>
          <ExternalLink size={10} />
        </a>
      </div>
    </div>
  )
}
