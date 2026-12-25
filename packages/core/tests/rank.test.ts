import { describe, expect, it } from 'vitest'
import { rankBetween } from '../src/index.ts'

describe('rankBetween', () => {
  it('gives a first rank, and ranks before and after it', () => {
    const first = rankBetween()
    expect(first).toBe('V')
    expect(rankBetween(first) > first).toBe(true)
    expect(rankBetween(undefined, first) < first).toBe(true)
  })

  it('gives a rank between two neighbours', () => {
    expect(rankBetween('a', 'b')).toBe('aV')
    const rank = rankBetween('a', 'aV')
    expect(rank > 'a' && rank < 'aV').toBe(true)
  })

  it('does not run out: 10,000 moves to the place just after the first (FR-2)', () => {
    const first = rankBetween()
    let after = rankBetween(first)
    const seen = new Set<string>()
    for (let i = 0; i < 10_000; i++) {
      const rank = rankBetween(first, after)
      expect(rank > first && rank < after).toBe(true)
      expect(seen.has(rank)).toBe(false)
      seen.add(rank)
      after = rank
    }
  })

  it('gives a rank after a very long rank of a peer', () => {
    const long = 'z'.repeat(200_000)
    expect(rankBetween(long)).toBe(`${long}V`)
    expect(rankBetween(long, `${long}V`)).toBe(`${long}G`)
  })

  it('gives the rank in the middle, also when the digits are near', () => {
    for (const [before, after, rank] of [
      ['z', null, 'zV'],
      ['zy', null, 'zz'],
      ['Uz', 'V', 'UzV'],
      ['U', 'V5', 'V'],
      ['a', 'a1', 'a0V'],
      ['a', 'a01', 'a00V'],
      [null, '1', '0V'],
      [null, '01', '00V'],
      ['ax', 'b', 'az'],
      ['1', '3', '2'],
    ] as const)
      expect(rankBetween(before, after), `${before} ${after}`).toBe(rank)
  })

  it('refuses ranks that are not in order or not valid', () => {
    expect(() => rankBetween('b', 'a')).toThrow(RangeError)
    expect(() => rankBetween('a', 'a')).toThrow(RangeError)
    expect(() => rankBetween('a0')).toThrow(RangeError)
    expect(() => rankBetween('a-')).toThrow(RangeError)
  })
})
