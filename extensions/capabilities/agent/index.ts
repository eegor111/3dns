import { Bot } from 'lucide-react'
import type { ExtensionManifest } from '@core/types'
import { AgentPanel } from './AgentPanel'
import { agentSettings } from './agentSettings'

export const AgentExtension: ExtensionManifest = {
  id: 'agent',
  icon: Bot,
  label: 'AI Agent',
  sidebarPanels: [
    {
      id: 'agent',
      icon: Bot,
      label: 'AI Agent',
      component: AgentPanel,
      defaultPosition: 'right',
      order: 20
    }
  ],
  settingsSection: agentSettings
}

export default AgentExtension
