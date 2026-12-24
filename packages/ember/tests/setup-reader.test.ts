import { describe, expect, it } from 'vitest'
import { readAnswer } from '../src/setup-reader.ts'
import type { SetupTopic } from '../src/setup-reader.ts'

// Saturday 19 December 2026.
const TODAY = '2026-12-19'
const LIBRARY = [
  { doc: 'sheet-q4', kind: 'sheet' as const, title: 'Q4 numbers' },
  { doc: 'slides-hiring', kind: 'slides' as const, title: 'Hiring plan' },
]

const read = (text: string, topic: SetupTopic | undefined = 'name') =>
  readAnswer(text, { today: TODAY, topic, library: LIBRARY })

describe('readAnswer', () => {
  it('reads a whole meeting from one message', () => {
    const found = read(
      "Joe's test meeting, 9 pm today for an hour. Agenda: intros 10 min, the demo 30, questions 20. Open a board for notes.",
    )
    expect(found.name).toBe("Joe's test meeting")
    expect([found.date, found.start, found.minutes]).toEqual(['2026-12-19', '21:00', 60])
    expect(found.agenda).toEqual([
      { title: 'Intros', minutes: 10 },
      { title: 'The demo', minutes: 30 },
      { title: 'Questions', minutes: 20 },
    ])
    expect(found.made).toEqual([{ kind: 'board', title: 'Notes' }])
    expect(found.linked).toEqual([])
  })

  it.each([
    ['9 pm today', '2026-12-19', '21:00'],
    ['9pm tonight', '2026-12-19', '21:00'],
    ['tonight at 9', '2026-12-19', '21:00'],
    ['9 pm today Dev 19th 2026', '2026-12-19', '21:00'],
    ['tomorrow at 2:30pm', '2026-12-20', '14:30'],
    ['Thursday 14 January at 10', '2027-01-14', '10:00'],
    ['next Tuesday at noon', '2026-12-22', '12:00'],
    ['Monday 9:15', '2026-12-21', '09:15'],
    ['Dec 3 at 16:00', '2027-12-03', '16:00'],
    ['the 3rd of March at 11am', '2027-03-03', '11:00'],
    ['2027-02-01 at 8 a.m.', '2027-02-01', '08:00'],
    ['Janaury 5 at 10', '2027-01-05', '10:00'],
  ])('reads the date and the start of "%s"', (text, date, start) => {
    const found = read(text, 'time')
    expect([found.date, found.start]).toEqual([date, start])
  })

  it.each([
    ['for an hour', 60],
    ['for 45 minutes', 45],
    ['for 1.5 hours', 90],
    ['an hour and a half', 90],
    ['half an hour', 30],
    ['90 min', 90],
    ['2 hrs', 120],
  ])('reads the length of "%s" as %i minutes', (text, minutes) => {
    expect(read(text, 'time').minutes).toBe(minutes)
  })

  it('reads the minutes of an agenda item as an item, not as the length', () => {
    const found = read('Agenda: intros 10 min, the demo 30', 'agenda')
    expect(found.minutes).toBeUndefined()
    expect(found.agenda).toEqual([
      { title: 'Intros', minutes: 10 },
      { title: 'The demo', minutes: 30 },
    ])
  })

  it('reads an agenda of one item on each line, as the design answers it', () => {
    const found = read(
      'Review of Q4 numbers, 10 min\nHiring plan, 15\nBudget for the Denver office, 15\nNext steps',
      'agenda',
    )
    expect(found.agenda).toEqual([
      { title: 'Review of Q4 numbers', minutes: 10 },
      { title: 'Hiring plan', minutes: 15 },
      { title: 'Budget for the Denver office', minutes: 15 },
      { title: 'Next steps', minutes: 5 },
    ])
    // The agenda is not a list of documents: "Hiring plan" links nothing here.
    expect(found.linked).toEqual([])
  })

  it('links the documents of the library, and makes new ones', () => {
    const found = read(
      'The Q4 numbers sheet and the hiring plan slides. Make a new board for the Denver options.',
      'documents',
    )
    expect(found.linked.map(document => document.doc)).toEqual(['sheet-q4', 'slides-hiring'])
    expect(found.made).toEqual([{ kind: 'board', title: 'Denver options' }])
  })

  it('makes a new document with the name of its kind when it has no title', () => {
    expect(read('Add a poll.', 'documents').made).toEqual([{ kind: 'poll', title: 'Poll' }])
    expect(read('We need a whiteboard', 'documents').made).toEqual([
      { kind: 'whiteboard', title: 'Whiteboard' },
    ])
  })

  it('takes the name before the time, or after "called"', () => {
    expect(read('Design review tomorrow at 2 pm for 45 min').name).toBe('Design review')
    expect(read('A meeting called Budget sync on Friday at 3pm').name).toBe('Budget sync')
    expect(read('Q1 planning').name).toBe('Q1 planning')
    // A weekday before the date ends the name too.
    expect(read('Q1 planning on Thursday 14 Janaury').name).toBe('Q1 planning')
    // When the question is about the time, a message with no time gives no name.
    expect(read('Soon', 'time').name).toBeUndefined()
  })

  it('reads a change after the interview', () => {
    expect(read('make it 45 minutes', undefined).minutes).toBe(45)
    expect(read('move it to 3 pm', undefined).start).toBe('15:00')
    expect(read('Pacific time', undefined).zone).toBe('America/Los_Angeles')
  })

  it('takes "no" as a skip of the question', () => {
    expect(read('No', 'agenda').skip).toBe(true)
    expect(read('no documents, thanks', 'documents').skip).toBe(true)
    expect(read('Use my usual colours', 'colours').skip).toBe(true)
    expect(read('Not now', 'name').skip).toBe(false)
  })

  it('takes no date that the calendar does not have', () => {
    for (const text of ['31 February at 10', 'February 30 at 10', '2027-02-29 at 10', '2027-13-01'])
      expect(read(text, 'time').date, text).toBeUndefined()
    expect(read('29 February 2028 at 10', 'time').date).toBe('2028-02-29')
  })

  it('takes hex codes', () => {
    expect(read('Use #0e7490 and #0b1720', 'colours').colours).toEqual(['#0e7490', '#0b1720'])
  })

  it('finds nothing in a message with no field', () => {
    const found = read('Soon', 'time')
    expect(found.found).toEqual([])
  })
})
