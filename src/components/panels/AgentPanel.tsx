export function AgentPanel() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: '10px' }}>
      <h3>Agent Assistant</h3>
      <div style={{ flex: 1, backgroundColor: '#1e1e1e', borderRadius: '4px', padding: '10px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ backgroundColor: '#2a2d3e', padding: '8px 12px', borderRadius: '8px', alignSelf: 'flex-start', maxWidth: '85%' }}>
          <p style={{ margin: 0, fontSize: '13px' }}>Hello! I'm your 3DNS Agent. How can I help you explore the connectome today?</p>
        </div>
      </div>
      <div style={{ display: 'flex', gap: '8px' }}>
        <input 
          type="text" 
          placeholder="Ask something..." 
          style={{ flex: 1, padding: '8px', borderRadius: '4px', border: '1px solid #333', backgroundColor: '#1e1e1e', color: '#fff' }}
        />
        <button style={{ padding: '8px 16px', borderRadius: '4px', border: 'none', backgroundColor: '#094771', color: '#fff', cursor: 'pointer' }}>
          Send
        </button>
      </div>
    </div>
  )
}
