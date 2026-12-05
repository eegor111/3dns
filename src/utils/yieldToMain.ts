/**
 * Lets the browser handle input and paint before long work continues.
 * Use between steps of a big job (or every few hundred loop items, via `createYielder`)
 * so the app never freezes for long.
 */
export function yieldToMain(): Promise<void> {
  const sched = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler
  if (sched?.yield) return sched.yield()
  // MessageChannel fires sooner than setTimeout(0), which browsers stretch to 4 ms
  return new Promise(resolve => {
    const ch = new MessageChannel()
    ch.port1.onmessage = () => resolve()
    ch.port2.postMessage(null)
  })
}

/** Returns a check that is true once `budgetMs` of work has passed since the last yield */
export function createYielder(budgetMs = 8) {
  let last = performance.now()
  return {
    due: () => performance.now() - last > budgetMs,
    yield: async () => {
      await yieldToMain()
      last = performance.now()
    }
  }
}
