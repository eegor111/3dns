import { Bot } from 'lucide-react'
import type { AppModule } from '../../types/module'
import { AgentPanel } from './AgentPanel'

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
      defaultPosition: 'right'
    }
  ]
}
