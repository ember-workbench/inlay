import { describe, expect, it } from 'vitest'
import { MemoryMap, Poll } from '../src/index.ts'
import type { RecordMap } from '../src/index.ts'

function memoryDoc() {
  const maps = new Map<string, RecordMap>()
  return {
    map(name: string): RecordMap {
      const map = maps.get(name) ?? new MemoryMap()
      maps.set(name, map)
      return map
    },
  }
}

const days = [
  { id: 'tue', label: 'Tuesday' },
  { id: 'thu', label: 'Thursday' },
]

describe('Poll', () => {
  it('keeps one vote for each user: a new vote replaces the old one (FR-8)', () => {
    const poll = new Poll(memoryDoc())
    poll.setup('Which day?', days)
    poll.vote('ana', 'tue')
    poll.vote('ana', 'thu')
    expect(poll.tally()).toEqual({ tue: 0, thu: 1 })
    expect(poll.voteOf('ana')).toBe('thu')
    poll.unvote('ana')
    expect(poll.tally()).toEqual({ tue: 0, thu: 0 })
  })

  it('refuses a vote when the poll is closed, or for an option that is not there', () => {
    const poll = new Poll(memoryDoc())
    poll.setup('Which day?', days)
    expect(() => poll.vote('ana', 'fri')).toThrow(/no option/)
    poll.close()
    expect(poll.state().closed).toBe(true)
    expect(() => poll.vote('ana', 'tue')).toThrow(/closed/)
    poll.open()
    poll.vote('ana', 'tue')
    expect(poll.tally()).toEqual({ tue: 1, thu: 0 })
  })

  it('does not count a vote that is not valid, from a peer', () => {
    const doc = memoryDoc()
    const poll = new Poll(doc, 'lunch')
    poll.setup('Which day?', days)
    doc.map('votes:lunch').set('ben', 'fri')
    doc.map('votes:lunch').set('chi', 3)
    expect(poll.tally()).toEqual({ tue: 0, thu: 0 })
    expect(poll.voteOf('chi')).toBeNull()
  })

  it('refuses two options with one id', () => {
    expect(() => new Poll(memoryDoc()).setup('Q', [days[0]!, days[0]!])).toThrow(/own id/)
  })

  it('tells the listeners about changes of the poll and the votes', () => {
    const poll = new Poll(memoryDoc())
    let changes = 0
    const stop = poll.onChange(() => changes++)
    poll.setup('Which day?', days)
    poll.vote('ana', 'tue')
    stop()
    poll.close()
    expect(changes).toBe(3)
  })
})

describe('Poll with keys from a peer', () => {
  it('counts options and votes whose id is a name of Object.prototype (review 9)', () => {
    const poll = new Poll(memoryDoc())
    poll.setup('Which?', [
      { id: 'constructor', label: 'C' },
      { id: '__proto__', label: 'P' },
    ])
    poll.vote('ana', 'constructor')
    poll.votes.set('ben', 'toString')
    poll.votes.set('chi', '__proto__')
    const tally = poll.tally()
    expect(Object.getPrototypeOf(tally)).toBeNull()
    expect({ ...tally }).toEqual({ constructor: 1, ['__proto__']: 1 })
  })

  it('clears the old votes, and writes the question and options as one value (review 9)', () => {
    const doc = memoryDoc()
    const poll = new Poll(doc)
    poll.setup('Which day?', days)
    poll.vote('ana', 'tue')
    const keys: string[][] = []
    poll.definition.onChange(changed => keys.push(changed))
    poll.setup('Which room?', [
      { id: 'tue', label: 'Room Tue' },
      { id: 'b', label: 'B' },
    ])
    expect(poll.voteOf('ana')).toBeNull()
    expect(poll.tally()).toEqual({ tue: 0, b: 0 })
    expect(keys.flat()).toContain('setup')
    expect(keys.flat()).not.toContain('question')
    expect(poll.state()).toEqual({
      question: 'Which room?',
      options: [
        { id: 'tue', label: 'Room Tue' },
        { id: 'b', label: 'B' },
      ],
      closed: false,
    })
  })

  it('still reads a poll that has the old keys `question` and `options`', () => {
    const doc = memoryDoc()
    doc.map('poll:poll').set('question', 'Old?')
    doc.map('poll:poll').set('options', [{ id: 'y', label: 'Yes' }])
    expect(new Poll(doc).state()).toEqual({
      question: 'Old?',
      options: [{ id: 'y', label: 'Yes' }],
      closed: false,
    })
  })
})

describe('Poll with a creator and settings', () => {
  const ana = { id: 'ana', name: 'Ana Lima' }

  it('keeps the creator and the results setting of the setup', () => {
    const poll = new Poll(memoryDoc())
    expect(poll.state().creator).toBeUndefined()
    poll.setup('Which day?', days, undefined, { creator: ana, hideResults: true })
    expect(poll.state()).toMatchObject({ creator: ana, hideResults: true })
  })

  it('ignores a creator from a peer that is not valid', () => {
    const doc = memoryDoc()
    doc.map('poll:poll').set('setup', { question: 'Q', options: [], creator: { id: 5 } })
    expect(new Poll(doc).state().creator).toBeUndefined()
  })

  it('changes the labels only, and keeps the votes, the creator and the settings', () => {
    const poll = new Poll(memoryDoc())
    poll.setup('Which day?', days, undefined, { creator: ana, hideResults: true })
    poll.vote('ben', 'tue')
    poll.relabel({ tue: 'Tuesday 5th', fri: 'Friday' })
    expect(poll.state()).toMatchObject({
      question: 'Which day?',
      options: [
        { id: 'tue', label: 'Tuesday 5th' },
        { id: 'thu', label: 'Thursday' },
      ],
      creator: ana,
      hideResults: true,
    })
    expect(poll.tally()).toEqual({ tue: 1, thu: 0 })
  })

  it('gives the voters of each option', () => {
    const poll = new Poll(memoryDoc())
    poll.setup('Which day?', days)
    poll.vote('ana', 'tue')
    poll.vote('ben', 'tue')
    poll.votes.set('chi', 'not there')
    expect({ ...poll.voters() }).toEqual({ tue: ['ana', 'ben'], thu: [] })
  })

  it('counts the turnout: the people here and the voters who left, each one time', () => {
    const poll = new Poll(memoryDoc())
    poll.setup('Which day?', days)
    poll.vote('ana', 'tue')
    poll.vote('gone', 'thu')
    expect(poll.turnout(['ana', 'ben'])).toEqual({ voted: 2, people: 3, waiting: ['ben'] })
  })
})
