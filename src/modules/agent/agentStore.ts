import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export const AGENT_MODELS = [
  { value: 'gemini-1.5-flash', label: 'Gemini 1.5 Flash' },
  { value: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
  { value: 'gemini-3.0-flash', label: 'Gemini 3.0 Flash' },
  { value: 'gemini-3.1-pro', label: 'Gemini 3.1 Pro' }
]

interface AgentState {
  model: string
}

export const useAgentStore = create<AgentState>()(persist(
  () => ({ model: AGENT_MODELS[0].value }),
  { name: '3dns:agent' }
))
