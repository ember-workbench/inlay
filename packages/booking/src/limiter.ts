import type { Instant } from './types'
import type { RateDecision, RateLimiter, RateRule } from './ports'

/** A rate limiter that always answers at once. */
export interface MemoryRateLimiter extends RateLimiter {
  take(key: string, rule: RateRule, now: Instant): RateDecision
}

/**
 * A rate limiter in the memory of one process, with fixed windows. It keeps no more than
 * `maxKeys` keys: it removes the ended windows first, then the oldest key. Use a shared limiter
 * when the host app runs more than one process.
 */
export function createMemoryRateLimiter(options: { maxKeys?: number } = {}): MemoryRateLimiter {
  const maxKeys = Math.max(1, options.maxKeys ?? 10_000)
  const windows = new Map<string, { count: number; resetAt: Instant }>()

  function makeRoom(now: Instant): void {
    for (const [key, window] of windows) if (window.resetAt <= now) windows.delete(key)
    while (windows.size >= maxKeys) {
      const oldest = windows.keys().next()
      if (oldest.done === true) return
      windows.delete(oldest.value)
    }
  }

  return {
    take(key, rule, now) {
      let window = windows.get(key)
      if (window === undefined || window.resetAt <= now) {
        windows.delete(key)
        if (windows.size >= maxKeys) makeRoom(now)
        window = { count: 0, resetAt: now + rule.windowMs }
        windows.set(key, window)
      }
      if (window.count >= rule.limit) return { allowed: false, retryAfterMs: window.resetAt - now }
      window.count += 1
      return { allowed: true, retryAfterMs: 0 }
    },
  }
}
