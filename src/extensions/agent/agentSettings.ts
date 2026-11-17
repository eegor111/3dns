import { Bot } from 'lucide-react'
import type { ExtensionSettingsSection } from '../../types/engine'
import { bind } from '../../store/bind'
import { AGENT_MODELS, useAgentStore } from './agentStore'

export const agentSettings: ExtensionSettingsSection = {
  id: 'agent',
  label: 'AI Agent',
  icon: Bot,
  settings: [
    { kind: 'choice', id: 'model', label: 'Model', options: AGENT_MODELS, layout: 'dropdown', bind: bind(useAgentStore, 'model') }
  ]
}
