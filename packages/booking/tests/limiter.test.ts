import { describe, expect, it } from 'vitest'
import { createMemoryRateLimiter } from '../src/index.ts'
import { rateLimiterSuite } from './limiter-suite.ts'

const rule = { limit: 2, windowMs: 1000 }

rateLimiterSuite('memory', async () => createMemoryRateLimiter())

describe('createMemoryRateLimiter', () => {
  it('keeps no more than its number of keys: it removes the ended windows first', () => {
    const limiter = createMemoryRateLimiter({ maxKeys: 2 })
    limiter.take('old', rule, 0)
    limiter.take('a', rule, 900)
    limiter.take('a', rule, 901)
    // The window of `old` ended. The window of `a` did not.
    limiter.take('b', rule, 1500)
    expect(limiter.take('a', rule, 1501).allowed).toBe(false)
    // With no ended window, the oldest key goes.
    limiter.take('c', rule, 1502)
    expect(limiter.take('a', rule, 1503).allowed).toBe(true)
  })
})
