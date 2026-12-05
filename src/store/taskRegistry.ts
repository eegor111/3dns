import { create } from 'zustand'

/**
 * Background work the user should know about (downloads, index builds, dataset loads).
 * Domain-agnostic: any extension starts / updates / ends a task by id; Core's LoadingTasks card shows them.
 * The app stays usable while tasks run; this is feedback, not a lock.
 */
export interface LoadingTask {
  id: string
  label: string
  /** Units done so far; with `total` this draws a progress bar, without it a busy bar */
  done?: number
  total?: number
  /** Short extra line, e.g. the file being worked on */
  detail?: string
}

interface TaskState {
  tasks: Record<string, LoadingTask>
}

export const useTaskRegistry = create<TaskState>(() => ({ tasks: {} }))

export function startTask(id: string, label: string, total?: number): void {
  useTaskRegistry.setState(s => ({ tasks: { ...s.tasks, [id]: { id, label, done: 0, total } } }))
}

export function updateTask(id: string, patch: Partial<Omit<LoadingTask, 'id'>>): void {
  useTaskRegistry.setState(s => {
    const current = s.tasks[id]
    if (!current) return s
    return { tasks: { ...s.tasks, [id]: { ...current, ...patch } } }
  })
}

export function endTask(id: string): void {
  useTaskRegistry.setState(s => {
    if (!s.tasks[id]) return s
    const next = { ...s.tasks }
    delete next[id]
    return { tasks: next }
  })
}

/** Show a task for as long as `work` runs */
export async function trackTask<T>(id: string, label: string, work: Promise<T>): Promise<T> {
  startTask(id, label)
  try {
    return await work
  } finally {
    endTask(id)
  }
}
