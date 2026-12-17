import { describe, expect, it } from 'vitest'
import { BookingError, openSlots } from '../src/index.ts'
import type { BookingPage, BusyBlock, Slot } from '../src/index.ts'
import { DAY, HOUR, MINUTE, at, page } from './fixtures.ts'

const NOW = at('2027-01-01T00:00:00Z')
const starts = (slots: readonly Slot[]): string[] =>
  slots.map(slot => new Date(slot.start).toISOString().slice(0, 16) + 'Z')
/** The open slots of one UTC day. */
const day = (
  on: BookingPage,
  date: string,
  busy: readonly BusyBlock[] = [],
  now = NOW,
  booked: readonly number[] = [],
): Slot[] =>
  openSlots(
    on,
    busy,
    { start: at(`${date}T00:00:00Z`), end: at(`${date}T00:00:00Z`) + DAY },
    now,
    booked,
  )

describe('openSlots', () => {
  it('gives the slots of the weekly hours, in the zone of the page', () => {
    const slots = day(
      page({ weeklyHours: { friday: [{ start: '09:00', end: '12:00' }] } }),
      '2027-01-15',
    )
    expect(starts(slots)).toEqual(['2027-01-15T14:00Z', '2027-01-15T15:00Z', '2027-01-15T16:00Z'])
    expect(slots[0]).toEqual({ start: at('2027-01-15T14:00:00Z'), end: at('2027-01-15T15:00:00Z') })
  })

  it('gives no slot on a weekday with no hours', () => {
    const friday = page({ weeklyHours: { friday: [{ start: '09:00', end: '12:00' }] } })
    expect(day(friday, '2027-01-16')).toEqual([])
  })

  it('starts a slot at each step, when the slot fits in the hours', () => {
    const slots = day(
      page({ stepMinutes: 30, weeklyHours: { friday: [{ start: '09:00', end: '11:30' }] } }),
      '2027-01-15',
    )
    expect(starts(slots)).toEqual([
      '2027-01-15T14:00Z',
      '2027-01-15T14:30Z',
      '2027-01-15T15:00Z',
      '2027-01-15T15:30Z',
    ])
  })

  it('gives the slots of two parts of a day, and each slot one time', () => {
    const slots = day(
      page({
        weeklyHours: {
          friday: [
            { start: '13:00', end: '15:00' },
            { start: '09:00', end: '10:00' },
            { start: '14:00', end: '15:00' },
          ],
        },
      }),
      '2027-01-15',
    )
    expect(starts(slots)).toEqual(['2027-01-15T14:00Z', '2027-01-15T18:00Z', '2027-01-15T19:00Z'])
  })

  it('gives hours to 24:00, and the hours of a zone east of UTC', () => {
    const slots = openSlots(
      page({ timeZone: 'Asia/Tokyo', weeklyHours: { friday: [{ start: '22:00', end: '24:00' }] } }),
      [],
      { start: at('2027-01-14T00:00:00Z'), end: at('2027-01-17T00:00:00Z') },
      NOW,
    )
    expect(starts(slots)).toEqual(['2027-01-15T13:00Z', '2027-01-15T14:00Z'])
  })

  it('gives only the slots that start in the range', () => {
    const slots = openSlots(
      page(),
      [],
      { start: at('2027-01-15T15:00:00Z'), end: at('2027-01-15T17:00:00Z') },
      NOW,
    )
    expect(starts(slots)).toEqual(['2027-01-15T15:00Z', '2027-01-15T16:00Z'])
  })

  it('gives the slots in the order of time, across days', () => {
    const slots = openSlots(
      page({
        weeklyHours: {
          friday: [{ start: '09:00', end: '10:00' }],
          saturday: [{ start: '09:00', end: '10:00' }],
        },
      }),
      [],
      { start: at('2027-01-11T00:00:00Z'), end: at('2027-01-25T00:00:00Z') },
      NOW,
    )
    expect(starts(slots)).toEqual([
      '2027-01-15T14:00Z',
      '2027-01-16T14:00Z',
      '2027-01-22T14:00Z',
      '2027-01-23T14:00Z',
    ])
  })

  describe('daylight-saving changes', () => {
    it('keeps 09:00 to 17:00 local on the two sides of the spring change', () => {
      // New York moves its clocks forward on 2027-03-14.
      const before = day(page(), '2027-03-13')
      const after = day(page(), '2027-03-14')
      expect(before).toHaveLength(8)
      expect(after).toHaveLength(8)
      expect(starts(before)[0]).toBe('2027-03-13T14:00Z')
      expect(starts(after)[0]).toBe('2027-03-14T13:00Z')
      expect(after.at(-1)?.end).toBe(at('2027-03-14T21:00:00Z'))
    })

    it('keeps 09:00 to 17:00 local on the two sides of the autumn change', () => {
      // New York moves its clocks back on 2027-11-07.
      const before = day(page(), '2027-11-06')
      const after = day(page(), '2027-11-07')
      expect(before).toHaveLength(8)
      expect(after).toHaveLength(8)
      expect(starts(before)[0]).toBe('2027-11-06T13:00Z')
      expect(starts(after)[0]).toBe('2027-11-07T14:00Z')
    })

    it('gives no slot in the hour that the clocks skip', () => {
      const night = page({
        slotMinutes: 30,
        stepMinutes: 30,
        weeklyHours: { sunday: [{ start: '01:00', end: '04:00' }] },
      })
      // 02:00 and 02:30 do not exist on this day.
      expect(starts(day(night, '2027-03-14'))).toEqual([
        '2027-03-14T06:00Z',
        '2027-03-14T06:30Z',
        '2027-03-14T07:00Z',
        '2027-03-14T07:30Z',
      ])
    })

    it('does not give a slot that ends after the hours because of the skipped hour', () => {
      const night = page({ weeklyHours: { sunday: [{ start: '01:00', end: '03:30' }] } })
      // 01:00 + 60 minutes is 03:00 local. 01:30 is not on the step.
      expect(starts(day(night, '2027-03-14'))).toEqual(['2027-03-14T06:00Z'])
      const long = page({
        slotMinutes: 120,
        weeklyHours: { sunday: [{ start: '01:00', end: '03:30' }] },
      })
      // 01:00 + 120 minutes is 04:00 local, after the hours.
      expect(day(long, '2027-03-14')).toEqual([])
    })

    it('gives the hour that the clocks repeat one time only', () => {
      const night = page({
        slotMinutes: 30,
        stepMinutes: 30,
        weeklyHours: { sunday: [{ start: '00:00', end: '03:00' }] },
      })
      // 01:00 and 01:30 occur two times on this day. The slots use the first time.
      expect(starts(day(night, '2027-11-07'))).toEqual([
        '2027-11-07T04:00Z',
        '2027-11-07T04:30Z',
        '2027-11-07T05:00Z',
        '2027-11-07T05:30Z',
        '2027-11-07T07:00Z',
        '2027-11-07T07:30Z',
      ])
    })

    it('uses the zone of the page, not the zone of the computer', () => {
      const london = page({ timeZone: 'Europe/London' })
      // London moves its clocks forward on 2027-03-28.
      expect(starts(day(london, '2027-03-27'))[0]).toBe('2027-03-27T09:00Z')
      expect(starts(day(london, '2027-03-28'))[0]).toBe('2027-03-28T08:00Z')
    })
  })

  describe('busy blocks and buffers', () => {
    const morning = page({ weeklyHours: { friday: [{ start: '09:00', end: '13:00' }] } })
    const busy = (start: string, end: string): BusyBlock => ({ start: at(start), end: at(end) })

    it('removes a slot that a busy block overlaps', () => {
      const slots = day(morning, '2027-01-15', [
        busy('2027-01-15T15:30:00Z', '2027-01-15T15:45:00Z'),
      ])
      expect(starts(slots)).toEqual(['2027-01-15T14:00Z', '2027-01-15T16:00Z', '2027-01-15T17:00Z'])
    })

    it('keeps a slot that a busy block only touches', () => {
      const slots = day(morning, '2027-01-15', [
        busy('2027-01-15T15:00:00Z', '2027-01-15T16:00:00Z'),
      ])
      expect(starts(slots)).toEqual(['2027-01-15T14:00Z', '2027-01-15T16:00Z', '2027-01-15T17:00Z'])
    })

    it('removes the slots that a long busy block overlaps in part', () => {
      const slots = day(morning, '2027-01-15', [
        busy('2027-01-15T14:59:00Z', '2027-01-15T16:01:00Z'),
      ])
      expect(starts(slots)).toEqual(['2027-01-15T17:00Z'])
    })

    it('keeps free time before and after a slot', () => {
      const padded = { ...morning, bufferBeforeMinutes: 15, bufferAfterMinutes: 30 }
      // The block touches 10:00 and 11:00 local. The buffers remove the slots on its two sides.
      const slots = day(padded, '2027-01-15', [
        busy('2027-01-15T15:00:00Z', '2027-01-15T16:00:00Z'),
      ])
      expect(starts(slots)).toEqual(['2027-01-15T17:00Z'])
    })

    it('keeps a slot when a busy block touches its buffer', () => {
      const padded = { ...morning, bufferBeforeMinutes: 15, bufferAfterMinutes: 30 }
      const slots = day(padded, '2027-01-15', [
        busy('2027-01-15T13:00:00Z', '2027-01-15T13:45:00Z'),
        busy('2027-01-15T15:30:00Z', '2027-01-15T15:45:00Z'),
      ])
      expect(starts(slots)).toEqual(['2027-01-15T14:00Z', '2027-01-15T16:00Z', '2027-01-15T17:00Z'])
    })

    it('ignores a busy block with no length', () => {
      const slots = day(morning, '2027-01-15', [
        busy('2027-01-15T14:30:00Z', '2027-01-15T14:30:00Z'),
      ])
      expect(slots).toHaveLength(4)
    })
  })

  describe('notice and the limit ahead', () => {
    it('gives no slot that starts before the minimum notice', () => {
      const now = at('2027-01-15T13:30:00Z')
      expect(starts(day(page({ minimumNoticeMinutes: 120 }), '2027-01-15', [], now))[0]).toBe(
        '2027-01-15T16:00Z',
      )
      // A slot that starts exactly at the end of the notice is open.
      expect(starts(day(page({ minimumNoticeMinutes: 90 }), '2027-01-15', [], now))[0]).toBe(
        '2027-01-15T15:00Z',
      )
    })

    it('gives no slot in the past', () => {
      const now = at('2027-01-15T14:00:01Z')
      expect(starts(day(page(), '2027-01-15', [], now))[0]).toBe('2027-01-15T15:00Z')
      expect(day(page(), '2027-01-14', [], now)).toEqual([])
    })

    it('gives no slot that starts after the limit ahead', () => {
      const now = at('2027-01-13T15:30:00Z')
      const slots = day(page({ maxDaysAhead: 2 }), '2027-01-15', [], now)
      expect(starts(slots)).toEqual(['2027-01-15T14:00Z', '2027-01-15T15:00Z'])
      expect(day(page({ maxDaysAhead: 2 }), '2027-01-16', [], now)).toEqual([])
    })

    it('does not work through a very long range', () => {
      const slots = openSlots(
        page({ maxDaysAhead: 1 }),
        [],
        { start: 0, end: at('9999-01-01T00:00:00Z') },
        NOW,
      )
      expect(slots.length).toBeLessThanOrEqual(16)
      expect(slots.length).toBeGreaterThan(0)
    })
  })

  describe('the daily limit', () => {
    const capped = page({ maxPerDay: 2 })

    it('gives no slot on a local day that has its number of bookings', () => {
      const booked = [at('2027-01-15T14:00:00Z'), at('2027-01-15T20:00:00Z')]
      expect(day(capped, '2027-01-15', [], NOW, booked)).toEqual([])
      expect(day(capped, '2027-01-16', [], NOW, booked)).toHaveLength(8)
    })

    it('gives slots on a day with fewer bookings', () => {
      expect(day(capped, '2027-01-15', [], NOW, [at('2027-01-15T14:00:00Z')])).toHaveLength(8)
    })

    it('counts a booking on its local day', () => {
      const tokyo = page({ timeZone: 'Asia/Tokyo', maxPerDay: 1 })
      // 23:30 UTC on 14 January is 08:30 on 15 January in Tokyo.
      const booked = [at('2027-01-14T23:30:00Z')]
      const range = { start: at('2027-01-13T15:00:00Z'), end: at('2027-01-15T15:00:00Z') }
      expect(
        starts(openSlots(tokyo, [], range, NOW, booked)).every(s => s < '2027-01-14T15:00Z'),
      ).toBe(true)
      expect(openSlots(tokyo, [], range, NOW, booked)).toHaveLength(8)
    })
  })

  describe('a page that is not valid', () => {
    const invalid: [string, Partial<BookingPage>][] = [
      ['a zone that does not exist', { timeZone: 'Mars/Olympus' }],
      ['a slot with no length', { slotMinutes: 0 }],
      ['a step that is not a whole number', { stepMinutes: 7.5 }],
      ['a negative buffer', { bufferBeforeMinutes: -5 }],
      ['a negative notice', { minimumNoticeMinutes: -1 }],
      ['a limit ahead of zero days', { maxDaysAhead: 0 }],
      ['a daily limit of zero', { maxPerDay: 0 }],
      [
        'hours that end before they start',
        { weeklyHours: { monday: [{ start: '12:00', end: '09:00' }] } },
      ],
      ['hours that are not a time', { weeklyHours: { monday: [{ start: '9am', end: '17:00' }] } }],
      ['hours after 24:00', { weeklyHours: { monday: [{ start: '09:00', end: '24:30' }] } }],
    ]
    it.each(invalid)('refuses %s', (_name, changes) => {
      const run = () => openSlots(page(changes), [], { start: NOW, end: NOW + DAY }, NOW)
      expect(run).toThrow(BookingError)
      expect(run).toThrow(expect.objectContaining({ code: 'INVALID_PAGE' }))
    })
  })

  it('refuses a range that is not valid', () => {
    for (const range of [
      { start: NOW + HOUR, end: NOW },
      { start: Number.NaN, end: NOW },
      { start: NOW, end: Number.POSITIVE_INFINITY },
    ])
      expect(() => openSlots(page(), [], range, NOW)).toThrow(
        expect.objectContaining({ code: 'INVALID_INPUT' }),
      )
    expect(openSlots(page(), [], { start: NOW, end: NOW }, NOW)).toEqual([])
    expect(MINUTE).toBe(60_000)
  })
})
