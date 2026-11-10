import { Bot } from 'lucide-react'
import type { AppModule } from '../../types/module'
import { AgentPanel } from './AgentPanel'
import { agentSettings } from './agentSettings'

export const AgentModule: AppModule = {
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
