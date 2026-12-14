// The behaviour of each `RateLimiter`: the limiter in memory and the limiter on PostgreSQL run
// the same tests. A backend gives a limiter with no count for each test.
import { beforeEach, describe, expect, it } from 'vitest'
import type { RateLimiter } from '../src/index.ts'

const rule = { limit: 2, windowMs: 1000 }

/** Runs the tests of the `RateLimiter` port on the limiters that `make` gives. */
export function rateLimiterSuite(name: string, make: () => Promise<RateLimiter>): void {
  describe(`RateLimiter: ${name}`, () => {
    let limiter: RateLimiter
    const take = async (key: string, now: number, given = rule) =>
      await limiter.take(key, given, now)

    beforeEach(async () => {
      limiter = await make()
    })

    it('allows the limit in one window, then refuses and gives the time to wait', async () => {
      expect(await take('a', 0)).toEqual({ allowed: true, retryAfterMs: 0 })
      expect(await take('a', 100)).toEqual({ allowed: true, retryAfterMs: 0 })
      expect(await take('a', 400)).toEqual({ allowed: false, retryAfterMs: 600 })
    })

    it('allows again in the next window', async () => {
      for (const now of [0, 1, 2]) await take('a', now)
      expect((await take('a', 999)).allowed).toBe(false)
      expect((await take('a', 1000)).allowed).toBe(true)
      expect((await take('a', 1001)).allowed).toBe(true)
      expect(await take('a', 1002)).toEqual({ allowed: false, retryAfterMs: 998 })
    })

    it('counts each key apart', async () => {
      for (const now of [0, 1, 2]) await take('a', now)
      expect((await take('b', 3)).allowed).toBe(true)
    })

    it('refuses each request for a limit of zero', async () => {
      expect(await take('a', 0, { limit: 0, windowMs: 1000 })).toEqual({
        allowed: false,
        retryAfterMs: 1000,
      })
    })

    it('keeps refusing while the window lasts', async () => {
      for (let now = 0; now < 20; now += 1) await take('a', now)
      expect(await take('a', 500)).toEqual({ allowed: false, retryAfterMs: 500 })
    })
  })
}
