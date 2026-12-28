// Lightweight offline queue for payment actions.
// When the browser is offline, actions (self-report / confirm) are
// stored in localStorage instead of failing. Once the browser comes
// back online, the queue is flushed against Supabase in order.
//
// This intentionally stays simple for v1: last-write-wins, no merge
// logic. A queued action replays the same Supabase call it would have
// made online.

const QUEUE_KEY = 'adashe_offline_queue_v1'

function readQueue() {
  try {
    const raw = localStorage.getItem(QUEUE_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

function writeQueue(queue) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue))
  } catch {
    // localStorage unavailable (private browsing, quota, etc.) — fail silently,
    // the action just won't survive a refresh while offline.
  }
}

/**
 * Enqueue an action to run later. `type` identifies which function in
 * the flush handler map should run it; `payload` is whatever that
 * function needs.
 */
export function enqueueAction(type, payload) {
  const queue = readQueue()
  queue.push({ id: crypto.randomUUID(), type, payload, queuedAt: Date.now() })
  writeQueue(queue)
}

export function getQueueLength() {
  return readQueue().length
}

/**
 * Runs every queued action in order against the provided handler map
 * ({ [type]: async (payload) => void }). Successfully-run actions are
 * removed; if one fails, it's kept and the flush stops there (so a
 * transient error doesn't drop later actions out of order).
 */
export async function flushQueue(handlers) {
  const queue = readQueue()
  if (queue.length === 0) return { flushed: 0, remaining: 0 }

  let flushed = 0
  const remaining = [...queue]

  while (remaining.length > 0) {
    const action = remaining[0]
    const handler = handlers[action.type]
    if (!handler) {
      // Unknown action type — drop it rather than block forever.
      remaining.shift()
      continue
    }
    try {
      await handler(action.payload)
      remaining.shift()
      flushed += 1
    } catch {
      break // stop at the first failure, keep the rest queued for next time
    }
  }

  writeQueue(remaining)
  return { flushed, remaining: remaining.length }
}

export function subscribeToOnline(callback) {
  window.addEventListener('online', callback)
  return () => window.removeEventListener('online', callback)
}
