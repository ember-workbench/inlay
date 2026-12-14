import { describe, expect, it } from 'vitest'
import {
  DEFAULT_BOOKING_TEXTS,
  bookingTexts,
  fillText,
  groupByDay,
  nextSlots,
  safeLink,
  slotsRange,
  whenText,
  zoneName,
} from '../src/booking.ts'

const HOUR = 3_600_000
const at = (iso: string) => Date.parse(iso)
const slot = (iso: string) => ({ start: at(iso), end: at(iso) + HOUR })

describe('fillText', () => {
  it('puts each value in its place, as text', () => {
    expect(fillText('Times in {zone} for {zone}', { zone: 'UTC' })).toBe('Times in UTC for UTC')
    expect(fillText('Hello {name}', { name: '<b>x</b>' })).toBe('Hello <b>x</b>')
    expect(fillText('No {such} value', {})).toBe('No {such} value')
  })
})

describe('bookingTexts', () => {
  it('gives the default texts, with the texts of the host in their place', () => {
    const texts = bookingTexts({ submit: 'Buchen' })
    expect(texts.submit).toBe('Buchen')
    expect(texts.name).toBe(DEFAULT_BOOKING_TEXTS.name)
    expect(bookingTexts(undefined)).toEqual(DEFAULT_BOOKING_TEXTS)
  })

  it('has no empty default text', () => {
    for (const [key, value] of Object.entries(DEFAULT_BOOKING_TEXTS))
      expect(value.length, key).toBeGreaterThan(0)
  })
})

describe('groupByDay', () => {
  const slots = [
    slot('2027-01-15T14:00:00Z'),
    slot('2027-01-15T22:00:00Z'),
    slot('2027-01-16T14:00:00Z'),
  ]

  it('puts each slot on its local day in the zone', () => {
    const days = groupByDay(slots, 'America/New_York', 'en-US')
    expect(days.map(day => [day.key, day.label, day.slots.map(s => s.label)])).toEqual([
      ['2027-01-15', 'Friday, January 15', ['9:00 AM', '5:00 PM']],
      ['2027-01-16', 'Saturday, January 16', ['9:00 AM']],
    ])
  })

  it('moves a slot to the next day in a zone that is ahead', () => {
    const days = groupByDay(slots, 'Asia/Tokyo', 'en-US')
    expect(days.map(day => [day.key, day.slots.map(s => s.label)])).toEqual([
      ['2027-01-15', ['11:00 PM']],
      ['2027-01-16', ['7:00 AM', '11:00 PM']],
    ])
  })

  it('gives each slot a key from its start, and keeps the order of time', () => {
    const days = groupByDay([...slots].reverse(), 'UTC', 'en-US')
    expect(days.flatMap(day => day.slots.map(s => s.key))).toEqual(slots.map(s => String(s.start)))
  })
})

describe('whenText', () => {
  it('gives the day and the times of a slot in the zone', () => {
    expect(whenText(slot('2027-01-15T14:00:00Z'), 'America/New_York', 'en-US')).toBe(
      'Friday, January 15, 2027, 9:00 AM – 10:00 AM',
    )
  })
})

describe('zoneName', () => {
  it('shows a zone with spaces in place of underscores', () => {
    expect(zoneName('America/New_York')).toBe('America/New York')
    expect(zoneName('UTC')).toBe('UTC')
  })
})

describe('nextSlots', () => {
  it('gives the next slots after a time', () => {
    const all = [
      slot('2027-01-15T14:00:00Z'),
      slot('2027-01-15T15:00:00Z'),
      slot('2027-01-15T16:00:00Z'),
    ]
    expect(nextSlots(all, at('2027-01-15T14:00:00Z'), 1)).toEqual([all[1]])
    expect(nextSlots(all, at('2027-01-15T17:00:00Z'), 3)).toEqual([])
  })
})

describe('slotsRange', () => {
  it('starts now and ends after the days ahead of the page, and no more than 28 days', () => {
    const now = at('2027-01-14T12:00:00Z')
    expect(slotsRange(now, 7)).toEqual({ start: now, end: now + 7 * 24 * HOUR })
    expect(slotsRange(now, 365)).toEqual({ start: now, end: now + 28 * 24 * HOUR })
  })
})

describe('safeLink', () => {
  it('keeps an http or https link and drops each other link', () => {
    expect(safeLink('https://meet.example/a')).toBe('https://meet.example/a')
    expect(safeLink('http://meet.example/a')).toBe('http://meet.example/a')
    for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', '/x', ''])
      expect(safeLink(bad), bad).toBeUndefined()
    expect(safeLink(undefined)).toBeUndefined()
  })
})
