// The time zones of the setup page. The list and the names come from `Intl`, so each IANA zone of the
// browser is there, and the core package needs no data of its own.

/** A time zone, as the setup page shows it. */
export interface TimeZone {
  /** The IANA name, for example `America/Edmonton`. */
  zone: string
  /** The name in the picker: `Mountain, Edmonton`. */
  label: string
  /** The name in the texts of the time: `Mountain`. */
  short: string
}

/** The zone of a browser or a server that gives none. */
const FALLBACK = 'UTC'

/** True for a zone that `Intl` knows. */
export function isTimeZone(zone: string): boolean {
  if (zone === '') return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone })
    return true
  } catch {
    return false
  }
}

/** The zone of this computer. */
export function browserZone(): string {
  const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone
  return zone !== undefined && isTimeZone(zone) ? zone : FALLBACK
}

/** The zones that have one name for each part of the year, so `Intl` gives no short name. */
const PLAIN: Readonly<Record<string, string>> = { UTC: 'UTC', 'Etc/UTC': 'UTC', 'Etc/GMT': 'GMT' }

/** The name of the time in `zone`: `Mountain`, `Central European`. The zone itself when it has none. */
export function zoneShort(zone: string): string {
  const plain = PLAIN[zone]
  if (plain !== undefined) return plain
  if (!isTimeZone(zone)) return zone
  const name = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longGeneric' })
    .formatToParts(0)
    .find(part => part.type === 'timeZoneName')?.value
  return name?.replace(/ (?:Standard )?Time$/, '') ?? zone
}

/**
 * The cities whose name in the list of the browser is an old one: Chrome says `Asia/Calcutta`. A
 * person looks for the name of today. The search finds the old name too: it is in the zone.
 */
const CITY_NOW: Readonly<Record<string, string>> = {
  Asmera: 'Asmara',
  Calcutta: 'Kolkata',
  'Coral Harbour': 'Atikokan',
  Enderbury: 'Kanton',
  Faeroe: 'Faroe',
  Godthab: 'Nuuk',
  Katmandu: 'Kathmandu',
  Kiev: 'Kyiv',
  Ponape: 'Pohnpei',
  Rangoon: 'Yangon',
  Saigon: 'Ho Chi Minh City',
  Truk: 'Chuuk',
}

/** The city of `zone`: `Edmonton`, `Buenos Aires`, `Kolkata`. */
function cityOf(zone: string): string {
  const city = (zone.split('/').at(-1) ?? zone).replaceAll('_', ' ')
  return CITY_NOW[city] ?? city
}

const made = new Map<string, TimeZone>()

/** The names of `zone`. */
export function timeZone(zone: string): TimeZone {
  const known = made.get(zone)
  if (known) return known
  const short = zoneShort(zone)
  const city = cityOf(zone)
  const found = { zone, short, label: short === city ? short : `${short}, ${city}` }
  made.set(zone, found)
  return found
}

/** Each time zone of the browser, in the order of the names. `also` is in the list always. */
export function timeZones(also: string = browserZone()): TimeZone[] {
  const zones = new Set([...Intl.supportedValuesOf('timeZone'), FALLBACK, also])
  return [...zones].map(timeZone).sort((a, b) => a.label.localeCompare(b.label, 'en-US'))
}
