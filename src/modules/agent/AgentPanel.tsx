import { useState } from 'react';
import { askGemini } from '../../services/gemini';

export function AgentPanel() {
  const [messages, setMessages] = useState<{role: 'user' | 'agent', text: string}[]>([
    { role: 'agent', text: "Hello! I'm your 3DNS Agent. How can I help you explore the connectome today?" }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [model, setModel] = useState('gemini-1.5-flash');

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;

    const userText = input.trim();
    setMessages(prev => [...prev, { role: 'user', text: userText }]);
    setInput('');
    setIsLoading(true);

    const responseText = await askGemini(userText, model);
    
    setMessages(prev => [...prev, { role: 'agent', text: responseText }]);
    setIsLoading(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleSend();
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: '10px' }}>
      <h3 style={{ color: 'var(--text-primary)' }}>Agent Assistant</h3>
      <div style={{ flex: 1, backgroundColor: 'var(--bg-primary)', borderRadius: '4px', padding: '10px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px', border: '1px solid var(--ui-border)' }}>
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
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-primary)' }}>{msg.text}</p>
          </div>
        ))}
        {isLoading && (
          <div style={{ alignSelf: 'flex-start', padding: '8px 12px' }}>
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-secondary)' }}>Thinking...</p>
          </div>
        )}
      </div>
      <div style={{ display: 'flex', gap: '8px' }}>
        <input 
          type="text" 
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask something..." 
          style={{ flex: 1, padding: '8px', borderRadius: '4px', border: '1px solid var(--ui-border)', backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
          disabled={isLoading}
        />
        <button 
          onClick={handleSend}
          disabled={isLoading}
          style={{ padding: '8px 16px', borderRadius: '4px', border: '1px solid var(--ui-border)', backgroundColor: isLoading ? 'var(--bg-primary)' : 'var(--bg-hover)', color: 'var(--text-primary)', cursor: isLoading ? 'not-allowed' : 'pointer' }}
        >
          Send
        </button>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <select 
          value={model} 
          onChange={(e) => setModel(e.target.value)}
          disabled={isLoading}
          style={{ padding: '4px 8px', borderRadius: '4px', border: '1px solid var(--ui-border)', backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: '11px', outline: 'none' }}
        >
          <option value="gemini-1.5-flash">Gemini 1.5 Flash</option>
          <option value="gemini-2.0-flash">Gemini 2.0 Flash</option>
          <option value="gemini-3.0-flash">Gemini 3.0 Flash</option>
          <option value="gemini-3.1-pro">Gemini 3.1 Pro</option>
        </select>
      </div>
    </div>
  )
}
