import { useState } from 'react'
import { Settings } from 'lucide-react'
import { useLayoutStore } from '@core/store'
import { IconButton } from '@core/ui'
import { askGemini } from './gemini'
import { useAgentStore } from './agentStore'

export function AgentPanel() {
  const [messages, setMessages] = useState<{ role: 'user' | 'agent'; text: string }[]>([
    { role: 'agent', text: "Hello! I'm your 3DNS assistant. How can I help you explore today?" }
  ])
  const [input, setInput] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const model = useAgentStore(s => s.model)

  const handleSend = async () => {
    if (!input.trim() || isLoading) return

    const userText = input.trim()
    setMessages(prev => [...prev, { role: 'user', text: userText }])
    setInput('')
    setIsLoading(true)

    const responseText = await askGemini(userText, model)

    setMessages(prev => [...prev, { role: 'agent', text: responseText }])
    setIsLoading(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      void handleSend()
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: 'var(--font-ui)' }}>
      <div
        style={{
          padding: '4px 8px',
          backgroundColor: 'var(--bg-header)',
          borderBottom: '1px solid var(--ui-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px'
        }}
      >
        <h3
          style={{
            margin: 0,
            fontSize: 'var(--text-xs)',
            fontWeight: 'var(--font-weight-medium)',
            textTransform: 'uppercase',
            letterSpacing: '1px',
            color: 'var(--text-secondary)'
          }}
        >
          AI Agent
        </h3>
        <IconButton
          icon={Settings}
          label="AI Agent settings"
          onTrigger={() => useLayoutStore.getState().openSettings('agent')}
        />
      </div>

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '10px', padding: '12px', minHeight: 0 }}>
        <div
          style={{
            flex: 1,
            backgroundColor: 'var(--bg-primary)',
            borderRadius: '4px',
            padding: '10px',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            border: '1px solid var(--ui-border)'
          }}
        >
          {messages.map((msg, idx) => (
            <div
              key={idx}
              style={{
                backgroundColor: msg.role === 'agent' ? 'var(--bg-secondary)' : 'var(--bg-hover)',
                border: msg.role === 'user' ? '1px solid var(--ui-border)' : 'none',
                padding: '8px 12px',
                borderRadius: '8px',
                alignSelf: msg.role === 'agent' ? 'flex-start' : 'flex-end',
                maxWidth: '85%'
              }}
            >
              <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--text-primary)' }}>{msg.text}</p>
            </div>
          ))}
          {isLoading && (
            <div style={{ alignSelf: 'flex-start', padding: '8px 12px' }}>
              <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>Thinking…</p>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask something…"
            style={{
              flex: 1,
              padding: '8px',
              borderRadius: '4px',
              border: '1px solid var(--ui-border-input)',
              backgroundColor: 'var(--bg-input)',
              color: 'var(--text-primary)',
              fontFamily: 'var(--font-ui)',
              fontSize: 'var(--text-sm)'
            }}
            disabled={isLoading}
          />
          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={isLoading}
            onMouseEnter={(e) => { if (!isLoading) e.currentTarget.style.backgroundColor = 'var(--bg-button-hover)' }}
            onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'var(--bg-button)' }}
            style={{
              padding: '8px 16px',
              borderRadius: '4px',
              border: 'none',
              backgroundColor: 'var(--bg-button)',
              color: 'var(--text-on-accent)',
              fontFamily: 'var(--font-ui)',
              fontWeight: 'var(--font-weight-medium)',
              opacity: isLoading ? 0.5 : 1,
              cursor: isLoading ? 'not-allowed' : 'pointer'
            }}
          >
            Send
          </button>
        </div>
      </div>
    </div>
  )
}
