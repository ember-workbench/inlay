import { describe, expect, it } from 'vitest'
import { SPEAK_HOLD, SPEAK_LEVEL, Speaking } from '../src/speaking.ts'

const levels = (entries: Record<string, number>) => new Map(Object.entries(entries))

describe('Speaking', () => {
  it('a person speaks when the level is at the limit or above it', () => {
    const speaking = new Speaking()
    expect(speaking.read(levels({ local: 0, ben: SPEAK_LEVEL, chi: SPEAK_LEVEL / 2 }), 0)).toEqual([
      'ben',
    ])
  })

  it('a person speaks for a short time after the last sound, so the mark does not flash', () => {
    const speaking = new Speaking()
    speaking.read(levels({ ben: 0.5 }), 1000)
    expect(speaking.read(levels({ ben: 0 }), 1000 + SPEAK_HOLD - 1)).toEqual(['ben'])
    expect(speaking.read(levels({ ben: 0 }), 1000 + SPEAK_HOLD)).toEqual([])
  })

  it('gives the people in the order of the levels, and forgets a person who left', () => {
    const speaking = new Speaking()
    expect(speaking.read(levels({ local: 0.4, ben: 0.3 }), 0)).toEqual(['local', 'ben'])
    expect(speaking.read(levels({ local: 0 }), 10)).toEqual(['local'])
    expect(speaking.read(levels({ local: 0, ben: 0 }), 20)).toEqual(['local'])
  })

  it('names the person who started to speak last', () => {
    const speaking = new Speaking()
    expect(speaking.latest).toBeUndefined()
    speaking.read(levels({ ben: 0.5, chi: 0 }), 0)
    expect(speaking.latest).toBe('ben')
    speaking.read(levels({ ben: 0.5, chi: 0.5 }), 100)
    expect(speaking.latest).toBe('chi')
    // Ben continues to speak: that is no new start.
    speaking.read(levels({ ben: 0.5, chi: 0 }), 200)
    expect(speaking.latest).toBe('chi')
    // Chi left: the person who speaks now is the latest.
    speaking.read(levels({ ben: 0.5 }), 300)
    expect(speaking.latest).toBe('ben')
  })
})
