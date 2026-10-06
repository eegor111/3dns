import { useProgress } from '@react-three/drei'

export const GlobalLoader = () => {
  const { active, progress, item, loaded, total } = useProgress()

  if (!active) return null;

  return (
    <div style={{
      position: 'absolute', bottom: 20, right: 20, zIndex: 9999,
      background: 'rgba(20, 20, 20, 0.95)', padding: '15px', borderRadius: '8px',
      border: '1px solid #333', color: '#fff', width: '350px',
      fontFamily: 'monospace', fontSize: '12px', boxShadow: '0 4px 12px rgba(0,0,0,0.5)'
    }}>
      <div style={{ marginBottom: '8px', display: 'flex', justifyContent: 'space-between', color: '#4EC9B0' }}>
        <strong>RENDERING ENGINE</strong>
        <span>{Math.round(progress)}% ({loaded}/{total})</span>
      </div>
      <div style={{ width: '100%', height: '4px', background: '#333', borderRadius: '2px', overflow: 'hidden' }}>
        <div style={{ width: `${progress}%`, height: '100%', background: '#4EC9B0', transition: 'width 0.1s' }} />
      </div>
      <div style={{ marginTop: '8px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: '#888' }} title={item}>
        {item ? `Parsing: ${item.split('/').pop()}` : 'Preparing geometry...'}
      </div>
    </div>
  )
}
