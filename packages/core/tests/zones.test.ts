import { afterEach, describe, expect, it, vi } from 'vitest'
import { browserZone, isTimeZone, timeZone, timeZones, zoneShort } from '../src/zones'

afterEach(() => vi.restoreAllMocks())

const resolved = (timeZone: string | undefined) =>
  vi
    .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
    .mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions)

describe('the time zones of the setup page', () => {
  it('has each IANA zone of the browser, one time', () => {
    const zones = timeZones('America/Edmonton').map(({ zone }) => zone)
    expect(zones.length).toBeGreaterThan(400)
    expect(new Set(zones).size).toBe(zones.length)
    for (const zone of Intl.supportedValuesOf('timeZone')) expect(zones).toContain(zone)
    expect(zones).toContain('UTC')
  })

  it('has the zone of the host also when the list of the browser does not', () => {
    expect(timeZones('Etc/GMT+7').map(({ zone }) => zone)).toContain('Etc/GMT+7')
  })

  it('names a zone by its time and its city', () => {
    expect(timeZone('America/Edmonton')).toEqual({
      zone: 'America/Edmonton',
      label: 'Mountain, Edmonton',
      short: 'Mountain',
    })
    expect(timeZone('America/New_York').label).toBe('Eastern, New York')
    expect(timeZone('Europe/Paris').label).toBe('Central European, Paris')
    expect(timeZone('UTC')).toEqual({ zone: 'UTC', label: 'UTC', short: 'UTC' })
  })

  it('names a city as people do today, also when the browser has an old name', () => {
    expect(timeZone('Asia/Calcutta').label).toMatch(/, Kolkata$/)
    expect(timeZone('Asia/Kolkata').label).toMatch(/, Kolkata$/)
    expect(timeZone('Asia/Katmandu').label).toMatch(/, Kathmandu$/)
    expect(timeZone('Europe/Kiev').label).toMatch(/, Kyiv$/)
    expect(timeZone('Asia/Saigon').label).toMatch(/, Ho Chi Minh City$/)
    // The zone itself stays: it is the name that `Intl` of this browser takes.
    expect(timeZone('Asia/Calcutta').zone).toBe('Asia/Calcutta')
  })

  it('is in the order of the names', () => {
    const labels = timeZones('UTC').map(({ label }) => label)
    expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b, 'en-US')))
  })

  it('knows a zone, and gives an unknown one back as its name', () => {
    expect(isTimeZone('America/Edmonton')).toBe(true)
    expect(isTimeZone('Mars/Olympus')).toBe(false)
    expect(isTimeZone('')).toBe(false)
    expect(zoneShort('Mars/Olympus')).toBe('Mars/Olympus')
  })

  it('starts from the zone of the browser, or from UTC', () => {
    resolved('America/Edmonton')
    expect(browserZone()).toBe('America/Edmonton')
    resolved(undefined)
    expect(browserZone()).toBe('UTC')
  })
})
