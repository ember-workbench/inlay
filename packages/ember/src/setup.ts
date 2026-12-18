// The plain parts of the meeting setup page: the draft that the form and the interview write, the
// texts of the time, the port of the interview agent and its scripted implementation, and the
// function that opens the room. The scripted agent calls no model and needs no network.
import { tracked } from '@glimmer/tracking'
import {
  colourRoles,
  CONTRAST_LIMIT,
  contrast,
  DEFAULT_LIVERY,
  hexColour,
  proposeLivery,
  ROOM_BRAND_LIMIT,
  roomLiveryValue,
  tenantOf,
  themeVariables,
} from '@inlay-ts/core'
import type { Kind, Livery, LiveryDrop, Meeting, MeetingTime } from '@inlay-ts/core'
import { DEFAULT_MEETING_TEXTS } from './meeting.ts'

/** A kind of document that a meeting can open, with its name on the setup page. */
export const SETUP_KINDS: readonly { kind: Exclude<Kind, 'meeting'>; label: string }[] = [
  { kind: 'board', label: 'Board' },
  { kind: 'sheet', label: 'Sheet' },
  { kind: 'slides', label: 'Slides' },
  { kind: 'poll', label: 'Poll' },
  { kind: 'whiteboard', label: 'Whiteboard' },
]

/** The name of a kind on the setup page, for example `Sheet`. */
export function kindLabel(kind: Kind): string {
  return SETUP_KINDS.find(entry => entry.kind === kind)?.label ?? kind
}

/** The time zones of the setup page. `short` is the name in the time texts. */
export const SETUP_ZONES: readonly { zone: string; label: string; short: string }[] = [
  { zone: 'America/New_York', label: 'Eastern (New York)', short: 'Eastern' },
  { zone: 'America/Chicago', label: 'Central (Chicago)', short: 'Central' },
  { zone: 'America/Denver', label: 'Mountain (Denver)', short: 'Mountain' },
  { zone: 'America/Los_Angeles', label: 'Pacific (Los Angeles)', short: 'Pacific' },
]

/** The lengths of the length picker, in minutes. */
export const SETUP_LENGTHS: readonly number[] = [30, 45, 60, 90]

/** The minutes of an agenda item that has no minutes of its own. */
export const DEFAULT_ITEM_MINUTES = 5

/** The colours of a livery that the livery card changes. */
export type LiveryColour = 'accent' | 'accentForeground' | 'background' | 'foreground' | 'tile'

/**
 * The fonts of the livery card. `file` is the value in the theme file; `css` is the stack of the
 * preview, as the design shows it.
 */
export const LIVERY_FONTS: readonly { key: string; name: string; file: string; css: string }[] = [
  {
    key: 'sans',
    name: 'The system sans',
    file: 'system-ui, sans-serif',
    css: "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  },
  {
    key: 'serif',
    name: 'Georgia, serif',
    file: 'Georgia, serif',
    css: "Georgia, 'Times New Roman', serif",
  },
]

/** The font of a livery in the list, or the first font. */
export function liveryFont(livery: Livery): (typeof LIVERY_FONTS)[number] {
  return LIVERY_FONTS.find(font => font.file === livery.font) ?? LIVERY_FONTS[0]!
}

/**
 * The declarations of a room in `livery`, for a `style` attribute: the `--inlay-meeting-*`
 * values of the theme file (the font as its full stack), and the Joinery tokens in the colours
 * of the livery. In that scope, the meeting components and the Joinery components read the
 * livery in a light and in a dark page.
 */
export function liveryStyle(livery: Livery): string {
  const font = liveryFont(livery).css
  const soft = `color-mix(in srgb, ${livery.foreground} 72%, ${livery.background})`
  const line = `color-mix(in srgb, ${livery.foreground} 22%, ${livery.background})`
  const meeting = themeVariables(livery).map(([name, value]) =>
    name === '--inlay-meeting-font' ? [name, font] : [name, value],
  )
  const tokens = [
    ['--background', livery.background],
    ['--foreground', livery.foreground],
    ['--card', livery.background],
    ['--card-foreground', livery.foreground],
    ['--popover', livery.background],
    ['--popover-foreground', livery.foreground],
    ['--primary', livery.accent],
    ['--primary-foreground', livery.accentForeground],
    ['--secondary', livery.tile],
    ['--secondary-foreground', livery.foreground],
    ['--muted', livery.tile],
    ['--muted-foreground', soft],
    ['--accent', livery.tile],
    ['--accent-foreground', livery.foreground],
    ['--border', line],
    ['--input', line],
    ['--ring', livery.accent],
    ['--radius', livery.radius],
  ]
  return [...meeting, ...tokens].map(([name, value]) => `${name}: ${value}`).join('; ')
}

/** The corners of the livery card. */
export const LIVERY_RADII: readonly { value: string; label: string }[] = [
  { value: '0px', label: 'Square, 0 px' },
  { value: '3px', label: 'Slight, 3 px' },
  { value: '8px', label: 'Soft, 8 px' },
  { value: '14px', label: 'Round, 14 px' },
]

/** A hex colour `#rrggbb` in a text. */
const HEX_CODE = /#[0-9a-f]{6}\b/gi

const zoneShort = (zone: string) => SETUP_ZONES.find(entry => entry.zone === zone)?.short ?? zone

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const TIME = /^(\d{2}):(\d{2})$/

/** The wall-clock time `minutes` after `date` and `time`, as a UTC date (no time zone maths). */
function wallClock(date: string, time: string, minutes = 0): Date | undefined {
  const d = DATE.exec(date)
  const t = TIME.exec(time)
  if (!d || !t) return undefined
  const at = Date.UTC(+d[1]!, +d[2]! - 1, +d[3]!, +t[1]!, +t[2]! + minutes)
  return Number.isNaN(at) ? undefined : new Date(at)
}

const format = (date: Date, options: Intl.DateTimeFormatOptions) =>
  date.toLocaleString('en-US', { ...options, timeZone: 'UTC' })

const clock = (date: Date) => format(date, { hour: 'numeric', minute: '2-digit' })

/**
 * The time as the setup page and the pre-join check show it:
 * `Thursday, January 14 · 10:00 AM to 10:45 AM Eastern`.
 */
export function setupWhen(date: string, time: string, minutes: number, zone: string): string {
  const start = wallClock(date, time)
  const end = wallClock(date, time, minutes)
  if (!start || !end) return 'Set a date and a start time'
  const day = format(start, { weekday: 'long', day: 'numeric', month: 'long' })
  return `${day} · ${clock(start)} to ${clock(end)} ${zoneShort(zone)}`
}

/** The time as the room shows it: `Thursday 14 January · 10:00 to 10:45 AM Eastern`. */
export function roomWhen(time: Partial<MeetingTime>): string {
  const [date, hour] = (time.start ?? '').split('T')
  if (date === undefined || hour === undefined || time.minutes === undefined) return ''
  const start = wallClock(date, hour)
  const end = wallClock(date, hour, time.minutes)
  if (!start || !end) return ''
  const day = `${format(start, { weekday: 'long' })} ${start.getUTCDate()} ${format(start, { month: 'long' })}`
  const from = clock(start)
  const to = clock(end)
  const samePeriod = from.slice(-2) === to.slice(-2)
  return `${day} · ${samePeriod ? from.slice(0, -3) : from} to ${to} ${zoneShort(time.zone ?? '')}`
}

/** The offset of `zone` from UTC at the instant `at`, in ms. Undefined for an unknown zone. */
function zoneOffset(at: number, zone: string): number | undefined {
  let parts: Intl.DateTimeFormatPart[]
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    }).formatToParts(at)
  } catch {
    return undefined
  }
  const part = (type: string) => Number(parts.find(entry => entry.type === type)?.value)
  const wall = Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute'),
    part('second'),
  )
  return wall - Math.floor(at / 1000) * 1000
}

/** The instant of the start of the meeting: its wall-clock time in its time zone. */
export function startInstant(time: Partial<MeetingTime>): number | undefined {
  const [date, hour] = (time.start ?? '').split('T')
  if (date === undefined || hour === undefined || time.zone === undefined) return undefined
  const wall = wallClock(date, hour)?.getTime()
  if (wall === undefined) return undefined
  // Two steps find the offset also near a change of the clocks.
  const first = zoneOffset(wall, time.zone)
  if (first === undefined) return undefined
  const second = zoneOffset(wall - first, time.zone) ?? first
  return wall - second
}

/** The whole minutes left at `now`, while the meeting runs. Undefined before or after it. */
export function minutesLeft(time: Partial<MeetingTime>, now: number): number | undefined {
  const start = startInstant(time)
  if (start === undefined || time.minutes === undefined) return undefined
  const end = start + time.minutes * 60_000
  if (now < start || now >= end) return undefined
  return Math.ceil((end - now) / 60_000)
}

/** An item of the agenda of the draft. */
export interface SetupAgendaItem {
  id: string
  title: string
  minutes: number
}

/** An Inlay document that a meeting can link: the host app gives the list. */
export interface LibraryDocument {
  /** The id of the document, as the host app knows it. */
  doc: string
  kind: Exclude<Kind, 'meeting'>
  title: string
}

/** A document of the draft: an existing Inlay document, or a new empty one. */
export interface SetupDocument {
  id: string
  kind: Exclude<Kind, 'meeting'>
  title: string
  source: 'linked' | 'new'
  /** The id of a linked document. A new document gets its id when the room opens. */
  doc?: string | undefined
}

/** What the room gets before the first person joins. */
export interface MeetingPreset {
  title: string
  tenant: string
  time: MeetingTime | undefined
  agenda: readonly { title: string; minutes: number }[]
  documents: readonly SetupDocument[]
  livery: Livery
}

/** How the agenda fits the length. `minutes` is the difference. */
export interface AgendaFit {
  state: 'fits' | 'over' | 'free'
  minutes: number
}

/**
 * The fields that the form and the interview agent write. An agent calls only these, the same
 * functions as the form.
 */
export interface SetupFill {
  readonly name: string
  readonly agenda: readonly SetupAgendaItem[]
  readonly livery: Livery
  setName(name: string): void
  setDate(date: string): void
  setStart(start: string): void
  setMinutes(minutes: number): void
  setZone(zone: string): void
  addAgendaItem(title: string, minutes?: number): void
  removeAgendaItem(id: string): void
  linkDocument(document: LibraryDocument): void
  newDocument(kind: Exclude<Kind, 'meeting'>, title: string): void
  removeDocument(id: string): void
  /** Proposes a livery from dropped colours (`proposeLivery`), on `base`. */
  dropColours(colours: readonly string[], base?: Livery): void
}

/** The draft of a meeting on the setup page. The form and the interview write it. */
export class SetupDraft implements SetupFill {
  @tracked name = ''
  @tracked date = ''
  @tracked start = ''
  @tracked minutes = 30
  @tracked zone = 'America/New_York'
  @tracked agenda: readonly SetupAgendaItem[] = []
  @tracked documents: readonly SetupDocument[] = []
  @tracked livery: Livery = DEFAULT_LIVERY
  /** The colours of the last drop or paste. `roles` gives the role of each in the livery. */
  @tracked colours: readonly string[] = []
  /** The id of the sample drop of the livery, or undefined when the person changed it. */
  @tracked sample: string | undefined
  #next = 0

  #id(prefix: string): string {
    this.#next += 1
    return `${prefix}${this.#next}`
  }

  setName = (name: string): void => {
    this.name = name
  }

  setDate = (date: string): void => {
    this.date = date
  }

  setStart = (start: string): void => {
    this.start = start
  }

  setMinutes = (minutes: number): void => {
    if (Number.isInteger(minutes) && minutes > 0) this.minutes = minutes
  }

  setZone = (zone: string): void => {
    this.zone = zone
  }

  addAgendaItem = (title: string, minutes = DEFAULT_ITEM_MINUTES): void => {
    const trimmed = title.trim()
    if (trimmed === '') throw new Error('An agenda item needs a title.')
    this.agenda = [...this.agenda, { id: this.#id('a'), title: trimmed, minutes }]
  }

  removeAgendaItem = (id: string): void => {
    this.agenda = this.agenda.filter(item => item.id !== id)
  }

  linkDocument = (document: LibraryDocument): void => {
    const { doc, kind, title } = document
    this.documents = [...this.documents, { id: this.#id('d'), kind, title, source: 'linked', doc }]
  }

  newDocument = (kind: Exclude<Kind, 'meeting'>, title: string): void => {
    const trimmed = title.trim()
    if (trimmed === '') throw new Error('A new document needs a title.')
    this.documents = [...this.documents, { id: this.#id('d'), kind, title: trimmed, source: 'new' }]
  }

  removeDocument = (id: string): void => {
    this.documents = this.documents.filter(document => document.id !== id)
  }

  /**
   * Takes dropped colours. With `base` (a sample drop, or a logo file that carries a livery),
   * the livery is `base`; without it, `proposeLivery` makes the livery from the colours.
   */
  dropColours = (colours: readonly string[], base?: Livery): void => {
    const hexes = [...new Set(colours.map(hexColour))]
    this.livery = base ?? proposeLivery(hexes, this.livery).livery
    this.colours = hexes
    this.sample = undefined
  }

  /** Takes the hex codes in `text`. False when the text has none. */
  pasteColours = (text: string): boolean => {
    const hexes = text.match(HEX_CODE) ?? []
    if (hexes.length === 0) return false
    this.dropColours(hexes)
    return true
  }

  /** The role of each colour of the last drop in the livery as it is now. */
  get roles(): LiveryDrop[] {
    return colourRoles(this.colours, this.livery)
  }

  #change(patch: Partial<Livery>) {
    this.livery = { ...this.livery, ...patch }
    this.sample = undefined
  }

  /** The brand also gives the mark and the tenant id. A room keeps up to `ROOM_BRAND_LIMIT` characters. */
  setBrand = (value: string): void => {
    const brand = value.slice(0, ROOM_BRAND_LIMIT)
    this.#change({
      brand,
      mark: (brand.trim()[0] ?? 'M').toUpperCase(),
      tenant: tenantOf(brand),
    })
  }

  setColour = (key: LiveryColour, hex: string): void => {
    this.#change({ [key]: hexColour(hex) })
  }

  setRadius = (radius: string): void => {
    this.#change({ radius })
  }

  setFont = (key: string): void => {
    const font = LIVERY_FONTS.find(entry => entry.key === key)
    if (font) this.#change({ font: font.file, fontName: font.name })
  }

  resetLivery = (): void => {
    this.livery = DEFAULT_LIVERY
    this.colours = []
    this.sample = 'default'
  }

  /** The minutes of the agenda together. */
  get total(): number {
    return this.agenda.reduce((sum, item) => sum + item.minutes, 0)
  }

  get fit(): AgendaFit {
    const over = this.total - this.minutes
    if (over === 0) return { state: 'fits', minutes: 0 }
    return over > 0 ? { state: 'over', minutes: over } : { state: 'free', minutes: -over }
  }

  /** The time, or undefined when the draft has no valid date and start. */
  get time(): MeetingTime | undefined {
    if (!wallClock(this.date, this.start)) return undefined
    return { start: `${this.date}T${this.start}`, minutes: this.minutes, zone: this.zone }
  }

  preset(): MeetingPreset {
    return {
      title: this.name.trim(),
      tenant: this.livery.tenant,
      time: this.time,
      agenda: this.agenda.map(({ title, minutes }) => ({ title, minutes })),
      documents: this.documents,
      livery: this.livery,
    }
  }
}

/** The role of each dropped colour, as the livery card says it. */
export function dropRoles(drops: readonly LiveryDrop[]): { hex: string; role: string }[] {
  return drops.map(drop => {
    switch (drop.role) {
      case 'accent':
        return { hex: drop.hex, role: 'Accent: buttons and marks' }
      case 'background':
        return { hex: drop.hex, role: 'Background' }
      case 'tile':
        return { hex: drop.hex, role: 'Video tile' }
      case 'foreground':
        return { hex: drop.hex, role: 'Text' }
      default:
        return {
          hex: drop.hex,
          role:
            drop.reason === 'contrast'
              ? `Not used. White text on it is ${drop.ratio.toFixed(1)}:1, under 4.5:1.`
              : 'Not used. The livery has one accent only.',
        }
    }
  })
}

const colours = (count: number) => `${count} colour${count === 1 ? '' : 's'}`

/** What the agent says about a drop. */
export function liveryNote(livery: Livery, drops: readonly LiveryDrop[]): string {
  if (drops.length === 0) {
    return 'No colours, so the meeting keeps the default livery: plain, with no brand. You can give colours later. The meeting does not change.'
  }
  const unused = (reason: 'contrast' | 'accent') =>
    drops.filter(drop => drop.role === 'unused' && drop.reason === reason).length
  const hard = unused('contrast')
  const extra = unused('accent')
  return [
    `I read ${colours(drops.length)}.`,
    contrast(livery.accent, '#ffffff') >= CONTRAST_LIMIT
      ? `${livery.accent} is the accent, because white text on it passes the contrast check.`
      : `No colour passes the contrast check with white text, so ${livery.accent} is the accent, with dark text.`,
    hard ? `I did not use ${colours(hard)}: text on it is hard to read.` : '',
    extra ? `I did not use ${colours(extra)}: the livery has one accent only.` : '',
    'I made the text and tile colours from these. Change each one in the form.',
  ]
    .filter(Boolean)
    .join(' ')
}

/** How many texts of the meeting catalog come from the default catalog. */
export function textsFromDefault(texts: Readonly<Record<string, string>>): {
  fromDefault: number
  total: number
} {
  const keys = Object.keys(DEFAULT_MEETING_TEXTS)
  return {
    fromDefault: keys.filter(key => !Object.hasOwn(texts, key)).length,
    total: keys.length,
  }
}

/** The livery of the Acme Legal sample of the design. */
export const ACME_LEGAL_LIVERY: Readonly<Livery> = Object.freeze({
  tenant: 'acme-legal',
  brand: 'Acme Legal',
  mark: 'A',
  accent: '#1e3a5f',
  accentForeground: '#ffffff',
  background: '#fbf8f3',
  foreground: '#1b2430',
  tile: '#ece6da',
  radius: '3px',
  font: 'Georgia, serif',
  fontName: 'Georgia, serif',
  texts: Object.freeze({}),
})

/** The livery of the Tidewater Clinic sample of the design. */
export const TIDEWATER_LIVERY: Readonly<Livery> = Object.freeze({
  tenant: 'tidewater-clinic',
  brand: 'Tidewater Clinic',
  mark: 'T',
  accent: '#0e7490',
  accentForeground: '#ffffff',
  background: '#0b1720',
  foreground: '#e6f1f4',
  tile: '#13242f',
  radius: '14px',
  font: 'system-ui, sans-serif',
  fontName: 'The system sans',
  texts: Object.freeze({}),
})

/** A sample drop of the interview: the colours of a logo or of hex codes, and its livery. */
export interface SampleDrop {
  id: string
  label: string
  /** What the person dropped, for example `A logo file`. */
  kind: string
  colours: readonly string[]
  /** The livery that the drop carries: the brand, the mark, the font and the radius. */
  livery: Livery
}

/** The three sample drops of the design. */
export const SAMPLE_DROPS: readonly SampleDrop[] = [
  {
    id: 'acme',
    label: 'Acme Legal',
    kind: 'A logo file',
    colours: ['#1e3a5f', '#b7791f', '#fbf8f3'],
    livery: ACME_LEGAL_LIVERY,
  },
  {
    id: 'tidewater',
    label: 'Tidewater Clinic',
    kind: 'Two hex codes',
    colours: ['#0e7490', '#0b1720'],
    livery: TIDEWATER_LIVERY,
  },
  { id: 'default', label: 'No colours', kind: 'The default', colours: [], livery: DEFAULT_LIVERY },
]

/** One line of the interview. */
export interface SetupEntry {
  id: number
  /** `drops`: the place of the sample drops. */
  from: 'agent' | 'person' | 'drops'
  text: string
  /** After an answer: the fields that it filled, for example `Filled: Name`. */
  filled?: string | undefined
}

/**
 * The port of the interview. An agent asks a question, takes an answer, fills fields through
 * `SetupFill` (the functions of the form) and proposes a livery from a drop. The scripted agent
 * implements it with no model. An agent that calls a model is a later work item.
 */
export interface SetupAgent {
  /** The interview so far, in order. */
  readonly transcript: readonly SetupEntry[]
  /** The number of questions. */
  readonly questions: number
  /** The number of questions with an answer. */
  readonly answered: number
  /** The question to answer now, or undefined when the interview is done. */
  question(): string | undefined
  /** Takes the answer of the person, and fills the fields that it names. */
  answer(text: string, fill: SetupFill): Promise<void>
  /** Takes dropped colours, and proposes a livery on `base`. */
  drop(colours: readonly string[], fill: SetupFill, base?: Livery): Promise<void>
}

/** The five questions of the design. */
export const SETUP_QUESTIONS: readonly string[] = [
  'What is the name of the meeting?',
  'When does it start, and how long is it?',
  'What is on the agenda? Paste a list, or drop a document.',
  'Which documents do you need in the meeting? Name them, drop files, or ask for a new one.',
  'Do you have brand colours? Drop a logo, paste hex codes, or give the address of your site.',
]

/** The four typed answers of the design, for the questions 1 to 4. */
export const DESIGN_ANSWERS: readonly string[] = [
  'Q1 planning',
  'Thursday 14 January at 10, for 45 minutes. Eastern time.',
  'Review of Q4 numbers, 10 min\nHiring plan, 15\nBudget for the Denver office, 15\nNext steps',
  'The Q4 numbers sheet and the hiring plan slides. Make a new board for the Denver options.',
]

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
]
const MONTH = `(${MONTHS.join('|')})`
const pad = (value: number) => String(value).padStart(2, '0')
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The date of `day` `month` on or after `today` (`YYYY-MM-DD`). */
function nextDate(day: number, month: number, today: string): string {
  const year = Number(today.slice(0, 4))
  const date = (y: number) => `${y}-${pad(month + 1)}-${pad(day)}`
  return date(year) >= today ? date(year) : date(year + 1)
}

/** The fields of a time answer: a date, a start, a length and a time zone. */
function parseTime(text: string, today: string) {
  const found: { date?: string; start?: string; minutes?: number; zone?: string } = {}
  const dayMonth = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH}`, 'i').exec(text)
  const monthDay = new RegExp(`${MONTH}\\s+(\\d{1,2})\\b`, 'i').exec(text)
  if (dayMonth) {
    found.date = nextDate(+dayMonth[1]!, MONTHS.indexOf(dayMonth[2]!.toLowerCase()), today)
  } else if (monthDay) {
    found.date = nextDate(+monthDay[2]!, MONTHS.indexOf(monthDay[1]!.toLowerCase()), today)
  }
  const at = /\bat\s+(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?/i.exec(text)
  if (at) {
    let hour = +at[1]!
    const period = at[3]?.toLowerCase().replace(/\./g, '')
    if (period === 'pm' && hour < 12) hour += 12
    if (period === 'am' && hour === 12) hour = 0
    if (hour < 24) found.start = `${pad(hour)}:${at[2] ?? '00'}`
  }
  const minutes = /(\d+)\s*(?:minutes|mins?)\b/i.exec(text)
  const hours = /(\d+(?:\.\d+)?)\s*hours?\b/i.exec(text)
  if (minutes) found.minutes = +minutes[1]!
  else if (hours) found.minutes = Math.round(+hours[1]! * 60)
  else if (/\ban hour\b/i.test(text)) found.minutes = 60
  const zone = SETUP_ZONES.find(entry => new RegExp(`\\b${entry.short}\\b`, 'i').test(text))
  if (zone) found.zone = zone.zone
  return found
}

/** The items of an agenda answer: one item on each line, with `, 10 min` or `, 10` at the end. */
function parseAgenda(text: string): { title: string; minutes: number }[] {
  return text
    .split(/\n|;/)
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      const match = /^(.*?)(?:[,:]\s*(\d+)\s*(?:min(?:utes|s)?)?)?\.?$/i.exec(line)
      const title = (match?.[1] ?? line).trim()
      const minutes = match?.[2] ? +match[2] : DEFAULT_ITEM_MINUTES
      return { title, minutes }
    })
    .filter(item => item.title !== '')
}

/**
 * A word of a new title that is also in an agenda item gets the noun after it from that item:
 * "Denver options" and "Budget for the Denver office" give "Denver office options".
 */
function fromAgenda(title: string, agenda: readonly SetupAgendaItem[]): string {
  return title
    .split(' ')
    .map((word, index, words) => {
      if (!/^[A-Z]/.test(word)) return word
      for (const item of agenda) {
        const next = new RegExp(`\\b${escape(word)}\\s+([a-z]+)\\b`).exec(item.title)?.[1]
        if (next && words[index + 1] !== next) return `${word} ${next}`
      }
      return word
    })
    .join(' ')
}

/** The scripted interview agent: the five questions of the design, with rules for the answers. */
export class ScriptedSetupAgent implements SetupAgent {
  readonly questions = SETUP_QUESTIONS.length
  // The first question is there from the start. The constructor does not read a tracked value,
  // so a component can make an agent while it renders.
  @tracked transcript: readonly SetupEntry[] = [{ id: 1, from: 'agent', text: SETUP_QUESTIONS[0]! }]
  @tracked answered = 0
  readonly #library: readonly LibraryDocument[]
  readonly #today: string
  #next = 0

  constructor(options: { library?: readonly LibraryDocument[]; today?: string } = {}) {
    this.#library = options.library ?? []
    this.#today = options.today ?? new Date().toISOString().slice(0, 10)
    this.#next = 1
  }

  question(): string | undefined {
    return SETUP_QUESTIONS[this.answered]
  }

  #add(entry: Omit<SetupEntry, 'id'>) {
    this.#next += 1
    this.transcript = [...this.transcript, { ...entry, id: this.#next }]
  }

  #ask() {
    const question = this.question()
    if (question === undefined) return
    this.#add({ from: 'agent', text: question })
    if (this.answered === SETUP_QUESTIONS.length - 1) this.#add({ from: 'drops', text: '' })
  }

  /** Says `text`, in place of the last thing the agent said after the drops. */
  #say(text: string) {
    const last = this.transcript.at(-1)
    if (last?.from === 'agent' && this.question() === undefined) {
      this.transcript = [...this.transcript.slice(0, -1), { ...last, text }]
    } else {
      this.#add({ from: 'agent', text })
    }
  }

  answer(text: string, fill: SetupFill): Promise<void> {
    const answer = text.trim()
    if (answer === '') return Promise.resolve()
    const step = this.answered
    const hexes = answer.match(HEX_CODE) ?? []
    if (step >= SETUP_QUESTIONS.length - 1) {
      this.#add({ from: 'person', text: answer })
      if (hexes.length > 0) return this.drop(hexes, fill)
      this.#add({
        from: 'agent',
        text:
          step === SETUP_QUESTIONS.length - 1
            ? 'I do not read sites or files here. Paste hex codes, or select a sample drop.'
            : 'Each answer is in the form now. Change a field in the form, or paste hex codes for new colours.',
      })
      return Promise.resolve()
    }
    const filled = this.#fill(step, answer, fill)
    if (filled === undefined) {
      this.#add({ from: 'person', text: answer })
      this.#add({ from: 'agent', text: RETRY[step] ?? 'I did not understand. Try again.' })
      return Promise.resolve()
    }
    this.#add({ from: 'person', text: answer, filled: `Filled: ${filled}` })
    this.answered = step + 1
    this.#ask()
    return Promise.resolve()
  }

  drop(colours: readonly string[], fill: SetupFill, base?: Livery): Promise<void> {
    fill.dropColours(colours, base)
    if (this.answered < SETUP_QUESTIONS.length) this.answered = SETUP_QUESTIONS.length
    this.#say(
      liveryNote(fill.livery, colourRoles([...new Set(colours.map(hexColour))], fill.livery)),
    )
    return Promise.resolve()
  }

  /** Fills the fields of the answer to question `step`. Undefined when it found nothing. */
  #fill(step: number, answer: string, fill: SetupFill): string | undefined {
    switch (step) {
      case 0:
        fill.setName(answer)
        return 'Name'
      case 1: {
        const time = parseTime(answer, this.#today)
        const names: string[] = []
        if (time.date) {
          fill.setDate(time.date)
          names.push('Date')
        }
        if (time.start) {
          fill.setStart(time.start)
          names.push('Start')
        }
        if (time.minutes) {
          fill.setMinutes(time.minutes)
          names.push('Length')
        }
        if (time.zone) {
          fill.setZone(time.zone)
          names.push('Time zone')
        }
        return names.length ? names.join(', ') : undefined
      }
      case 2: {
        const items = parseAgenda(answer)
        if (items.length === 0) return undefined
        for (const item of fill.agenda) fill.removeAgendaItem(item.id)
        for (const item of items) fill.addAgendaItem(item.title, item.minutes)
        return `Agenda, ${items.length} item${items.length === 1 ? '' : 's'}`
      }
      default:
        return this.#documents(answer, fill)
    }
  }

  #documents(answer: string, fill: SetupFill): string | undefined {
    const lower = answer.toLowerCase()
    const linked = this.#library
      .map(document => ({ document, at: lower.indexOf(document.title.toLowerCase()) }))
      .filter(entry => entry.at >= 0)
      .sort((a, b) => a.at - b.at)
    for (const { document } of linked) fill.linkDocument(document)
    const kinds = SETUP_KINDS.map(entry => entry.kind).join('|')
    const made = [
      ...answer.matchAll(
        new RegExp(`\\bnew\\s+(${kinds})\\s+(?:for|called|named)\\s+(?:the\\s+)?([^.]+)`, 'gi'),
      ),
    ]
    for (const match of made) {
      const kind = SETUP_KINDS.find(entry => entry.kind === match[1]!.toLowerCase())!.kind
      fill.newDocument(kind, capital(fromAgenda(match[2]!.trim(), fill.agenda)))
    }
    const count = linked.length + made.length
    if (count === 0) return undefined
    return `Documents, ${count}${made.length ? ` (${made.length} new)` : ''}`
  }
}

/** What the agent says when it found nothing in an answer. */
const RETRY: Record<number, string> = {
  1: 'I did not find a date or a time. Try: Thursday 14 January at 10, for 45 minutes.',
  2: 'I did not find an item. Put each item on its own line.',
  3: 'I did not find a document. Name a document, or ask for a new board, sheet, slides, poll or whiteboard.',
}

/** The options of `openRoom`. */
export interface OpenRoomOptions {
  /** The id of the host. */
  host: string
  /** Makes a new, empty Inlay document of `kind`, and gives its id. No outside file is read. */
  createDocument: (kind: Exclude<Kind, 'meeting'>, title: string) => Promise<string>
  /** Makes the id of each record. `crypto.randomUUID` without it. */
  newId?: (() => string) | undefined
  origin?: unknown
}

/**
 * Writes the preset into the meeting before the first person joins: `Meeting.setup` with the
 * title, the tenant, the host and the time, then the livery of the room, the agenda with minutes
 * and the documents. A livery that a room does not keep throws before a document is made.
 */
export async function openRoom(
  meeting: Meeting,
  preset: MeetingPreset,
  options: OpenRoomOptions,
): Promise<void> {
  const newId = options.newId ?? (() => crypto.randomUUID())
  roomLiveryValue(preset.livery)
  const documents = []
  for (const document of preset.documents) {
    const doc = document.doc ?? (await options.createDocument(document.kind, document.title))
    documents.push({ doc, kind: document.kind, title: document.title })
  }
  const { origin } = options
  meeting.setup(
    { title: preset.title, tenant: preset.tenant, host: options.host, ...preset.time },
    origin,
  )
  meeting.setLivery(preset.livery, origin)
  for (const item of preset.agenda) meeting.addAgendaItem({ id: newId(), ...item }, {}, origin)
  for (const document of documents) meeting.openDocument({ id: newId(), ...document }, {}, origin)
}
