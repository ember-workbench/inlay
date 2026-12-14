import { describe, expect, it } from 'vitest'
import { instantsOfWall, isTimeZone, wallOf } from '../src/zone.ts'
import { at } from './fixtures.ts'

// A wall time is the local date and time, written as the UTC instant with the same fields.
const wall = (local: string): number => at(`${local}Z`)

describe('wallOf', () => {
  it('gives the local date and time of an instant', () => {
    expect(wallOf('America/New_York', at('2027-01-15T14:30:00Z'))).toBe(wall('2027-01-15T09:30:00'))
    expect(wallOf('America/New_York', at('2027-07-15T14:30:00Z'))).toBe(wall('2027-07-15T10:30:00'))
    expect(wallOf('Asia/Kolkata', at('2027-01-15T20:00:00Z'))).toBe(wall('2027-01-16T01:30:00'))
    expect(wallOf('UTC', at('2027-01-15T00:00:00Z'))).toBe(wall('2027-01-15T00:00:00'))
  })

  it('keeps the milliseconds', () => {
    expect(wallOf('Europe/Paris', at('2027-01-15T10:00:00.250Z'))).toBe(
      wall('2027-01-15T11:00:00.250'),
    )
  })
})

describe('instantsOfWall', () => {
  it('gives one instant for a usual local time', () => {
    expect(instantsOfWall('America/New_York', wall('2027-01-15T09:00:00'))).toEqual([
      at('2027-01-15T14:00:00Z'),
    ])
    expect(instantsOfWall('Pacific/Kiritimati', wall('2027-01-15T09:00:00'))).toEqual([
      at('2027-01-14T19:00:00Z'),
    ])
  })

  it('gives no instant for a local time that the clocks skip', () => {
    expect(instantsOfWall('America/New_York', wall('2027-03-14T02:30:00'))).toEqual([])
    expect(instantsOfWall('Europe/London', wall('2027-03-28T01:00:00'))).toEqual([])
    expect(instantsOfWall('America/New_York', wall('2027-03-14T03:00:00'))).toEqual([
      at('2027-03-14T07:00:00Z'),
    ])
  })

  it('gives the two instants of a local time that the clocks repeat, the first one first', () => {
    expect(instantsOfWall('America/New_York', wall('2027-11-07T01:30:00'))).toEqual([
      at('2027-11-07T05:30:00Z'),
      at('2027-11-07T06:30:00Z'),
    ])
    // Lord Howe Island moves its clocks by 30 minutes.
    expect(instantsOfWall('Australia/Lord_Howe', wall('2027-04-04T01:45:00'))).toHaveLength(2)
    expect(instantsOfWall('Australia/Lord_Howe', wall('2027-04-04T01:15:00'))).toHaveLength(1)
  })
})

describe('isTimeZone', () => {
  it('accepts an IANA zone and refuses other text', () => {
    expect(isTimeZone('Europe/Berlin')).toBe(true)
    expect(isTimeZone('UTC')).toBe(true)
    expect(isTimeZone('Mars/Olympus')).toBe(false)
    expect(isTimeZone('')).toBe(false)
  })
})
