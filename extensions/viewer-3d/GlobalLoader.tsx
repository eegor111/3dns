import { useProgress } from '@react-three/drei'

export const GlobalLoader = () => {
  const { active, progress, item, loaded, total } = useProgress()

  if (!active) return null;

  return (
    <div style={{
      position: 'absolute', bottom: 20, right: 20, zIndex: 9999,
      background: 'var(--bg-secondary)', padding: '15px', borderRadius: '8px',
      border: '1px solid var(--ui-border)', color: 'var(--text-primary)', width: '350px',
      fontFamily: 'var(--font-ui)', fontSize: '12px', boxShadow: '0 4px 12px var(--ui-shadow)'
    }}>
      <div style={{ marginBottom: '8px', display: 'flex', justifyContent: 'space-between', color: 'var(--accent-active)' }}>
        <strong>RENDERING ENGINE</strong>
        <span>{Math.round(progress)}% ({loaded}/{total})</span>
      </div>
      <div style={{ width: '100%', height: '4px', background: 'var(--ui-border)', borderRadius: '2px', overflow: 'hidden' }}>
        <div style={{ width: `${progress}%`, height: '100%', background: 'var(--accent-active)', transition: 'width 0.1s' }} />
      </div>
      <div style={{ marginTop: '8px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--text-secondary)' }} title={item}>
        {item ? `Parsing: ${item.split('/').pop()}` : 'Preparing geometry...'}
      </div>
    </div>
  )
}
