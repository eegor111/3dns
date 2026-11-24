import { Bot } from 'lucide-react'
import type { ExtensionSettingsSection } from '@core/types'
import { bind } from '@core/store'
import { AGENT_MODELS, useAgentStore } from './agentStore'

export const agentSettings: ExtensionSettingsSection = {
  id: 'agent',
  label: 'AI Agent',
  icon: Bot,
  settings: [
    { kind: 'choice', id: 'model', label: 'Model', options: AGENT_MODELS, layout: 'dropdown', bind: bind(useAgentStore, 'model') }
  ]
}
