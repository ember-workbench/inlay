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
import type {
  AgentImage,
  Kind,
  Livery,
  LiveryDrop,
  Meeting,
  MeetingTime,
  MissingField,
} from '@inlay-ts/core'
import { DEFAULT_ITEM_MINUTES, HEX_CODE, SETUP_ZONES } from './setup-kinds.ts'
import type { LibraryDocument } from './setup-kinds.ts'
import { readAnswer } from './setup-reader.ts'
import type { FoundFields, SetupTopic } from './setup-reader.ts'

export { DEFAULT_ITEM_MINUTES, kindLabel, SETUP_KINDS, SETUP_ZONES } from './setup-kinds.ts'
export type { LibraryDocument } from './setup-kinds.ts'
export { readAnswer } from './setup-reader.ts'
export type { FoundFields, ReadContext, SetupTopic } from './setup-reader.ts'
import { DEFAULT_MEETING_TEXTS } from './meeting.ts'

/** The lengths of the length picker, in minutes. */
export const SETUP_LENGTHS: readonly number[] = [30, 45, 60, 90]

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
  readonly date: string
  readonly start: string
  readonly minutes: number
  readonly zone: string
  readonly agenda: readonly SetupAgendaItem[]
  readonly documents: readonly SetupDocument[]
  readonly livery: Livery
  /** What the room still needs before it can open. */
  readonly missing: readonly MissingField[]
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
  /** The brand name of the livery. */
  setBrand(brand: string): void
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
    // A room refuses other minutes, so a draft with them could not open.
    const valid = Number.isInteger(minutes) && minutes > 0 ? minutes : DEFAULT_ITEM_MINUTES
    this.agenda = [...this.agenda, { id: this.#id('a'), title: trimmed, minutes: valid }]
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
      mark: (Array.from(brand.trim())[0] ?? 'M').toUpperCase(),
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

  get missing(): MissingField[] {
    const missing: MissingField[] = []
    if (this.name.trim() === '') missing.push('name')
    if (!this.time) missing.push('time')
    if (this.agenda.length === 0) missing.push('agenda')
    return missing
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
  /**
   * `drops`: the place of the sample drops. `summary`: the place of the summary of the meeting,
   * after an answer that filled a field. The page shows the draft as it is now there. `step`: one
   * thing that the agent does in a turn, for example `Reading example.com`.
   */
  from: 'agent' | 'person' | 'drops' | 'summary' | 'step'
  text: string
  /** A step that is done. A step without it is in progress. */
  done?: boolean | undefined
  /** After an answer: the fields that it filled, for example `Filled: Name`. */
  filled?: string | undefined
  /** The names of the images of a message of the person. */
  attached?: readonly string[] | undefined
}

/**
 * The port of the interview. An agent takes each message of the person, fills fields through
 * `SetupFill` (the functions of the form) and proposes a livery from a drop. `ScriptedSetupAgent`
 * reads with fixed rules and calls no model; `RemoteSetupAgent` calls the setup agent server
 * (ADR 0011).
 */
export interface SetupAgent {
  /** The interview so far, in order. An agent that streams changes it during a turn. */
  readonly transcript: readonly SetupEntry[]
  /** The number of fixed questions, for an agent that has them. */
  readonly questions?: number
  /** The number of fixed questions with an answer. */
  readonly answered?: number
  /** True while the agent works on a message. */
  readonly busy?: boolean
  /** What the agent does now, for example `Reading example.com`, or undefined. */
  readonly status?: string | undefined
  /** True when the agent reads images. Without it, the page sends only the colours of an image. */
  readonly takesImages?: boolean
  /** The question to answer now, or undefined when the meeting is ready. */
  question(): string | undefined
  /** Takes the message of the person and its images, and fills the fields that it names. */
  answer(text: string, fill: SetupFill, images?: readonly AgentImage[]): Promise<void>
  /** Takes dropped colours, and proposes a livery on `base`. */
  drop(colours: readonly string[], fill: SetupFill, base?: Livery): Promise<void>
  /** Stops the turn in progress. The reply so far stays. An agent that cannot stop has none. */
  stop?(): void
}

/** What the room still needs, as the interview says it. */
export function missingText(missing: readonly MissingField[]): string {
  if (missing.length === 0) return 'Ready to check'
  const names = { name: 'the name', time: 'the time', agenda: 'the agenda' }
  const words = missing.map(field => names[field])
  const list =
    words.length === 1 ? words[0]! : `${words.slice(0, -1).join(', ')} and ${words.at(-1)!}`
  return `Still needed: ${list}`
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

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const pad = (value: number) => String(value).padStart(2, '0')

/** `YYYY-MM-DD` of `date` on the clock of this machine, not in UTC. */
function localDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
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

/** The first thing that the agent says: the host can give the whole meeting in one message. */
export const SETUP_INTRO =
  'Tell me about the meeting, as you would in an email: the name, the time, the agenda and the documents. I ask only for what is missing.'

/** What the agent says when each question has an answer. */
export const SETUP_READY = 'The meeting is ready. Check it, then open the room.'

const TOPICS: readonly SetupTopic[] = ['name', 'time', 'agenda', 'documents', 'colours']

/** What the agent says when it found nothing in an answer to the question of a topic. */
const RETRY: Partial<Record<SetupTopic, string>> = {
  time: 'I did not find a day or a time. Try: today at 9 pm for an hour, or Thursday 14 January at 10 for 45 minutes.',
  agenda:
    'I did not find an item. Put each item on its own line, or write "Agenda:" and the items. Say "no" to skip it.',
  documents:
    'I did not find a document. Name a document, or ask for a new board, sheet, slides, poll or whiteboard. Say "no" to skip it.',
  colours:
    'I do not read sites or files here. Paste hex codes, select a sample drop, or say "no" to keep the colours.',
}

/**
 * The scripted interview agent. It reads each message of the host in plain words
 * (`readAnswer`): one message can give the name, the time, the agenda and the documents. Then it
 * asks the questions of the design that still have no answer, in order. The host can say "no" to
 * the agenda, the documents and the colours. After the interview, a message changes the fields
 * that it names ("make it 45 minutes").
 */
export class ScriptedSetupAgent implements SetupAgent {
  readonly questions = SETUP_QUESTIONS.length
  // The first text is there from the start. The constructor does not read a tracked value, so a
  // component can make an agent while it renders.
  @tracked transcript: readonly SetupEntry[] = [{ id: 1, from: 'agent', text: SETUP_INTRO }]
  @tracked answered = 0
  /** The date of today, `YYYY-MM-DD`, on the clock of the host. */
  readonly today: string
  readonly #library: readonly LibraryDocument[]
  readonly #done = new Set<SetupTopic>()
  #date = false
  #start = false
  #next = 1

  constructor(options: { library?: readonly LibraryDocument[]; today?: string; now?: Date } = {}) {
    this.#library = options.library ?? []
    this.today = options.today ?? localDate(options.now ?? new Date())
  }

  /** The topic of the question to answer now, or undefined when the interview is done. */
  get topic(): SetupTopic | undefined {
    return TOPICS.find(topic => !this.#done.has(topic))
  }

  question(): string | undefined {
    const topic = this.topic
    if (topic === undefined) return undefined
    if (topic === 'time' && this.#date && !this.#start) return 'What time does it start?'
    if (topic === 'time' && this.#start && !this.#date) return 'On what day is it?'
    return SETUP_QUESTIONS[TOPICS.indexOf(topic)]
  }

  #add(entry: Omit<SetupEntry, 'id'>) {
    this.#next += 1
    this.transcript = [...this.transcript, { ...entry, id: this.#next }]
  }

  #finish(topic: SetupTopic) {
    this.#done.add(topic)
    this.answered = this.#done.size
  }

  /** Asks the next question, or says that the meeting is ready. */
  #ask() {
    const question = this.question()
    if (question === undefined) {
      this.#add({ from: 'agent', text: SETUP_READY })
      return
    }
    this.#add({ from: 'agent', text: question })
    if (this.topic === 'colours') this.#add({ from: 'drops', text: '' })
  }

  /** Says `text`, in place of the last thing the agent said after the interview. */
  #say(text: string) {
    const last = this.transcript.at(-1)
    if (last?.from === 'agent' && this.topic === undefined) {
      this.transcript = [...this.transcript.slice(0, -1), { ...last, text }]
    } else {
      this.#add({ from: 'agent', text })
    }
  }

  answer(text: string, fill: SetupFill): Promise<void> {
    const answer = text.trim()
    if (answer !== '') this.#take(answer, fill)
    return Promise.resolve()
  }

  #take(answer: string, fill: SetupFill) {
    const topic = this.topic
    const found = readAnswer(answer, { today: this.today, topic, library: this.#library })
    const filled = this.#fill(found, fill)

    if (filled.length === 0 && !found.skip && found.colours.length === 0) {
      this.#add({ from: 'person', text: answer })
      this.#add({ from: 'agent', text: notUnderstood(topic) })
      return
    }
    this.#addAnswer(answer, filled)
    if (found.skip && topic) this.#finish(topic)
    if (found.colours.length) this.#takeColours(found.colours, fill)
    if (topic !== undefined) this.#ask()
    else if (filled.length) this.#add({ from: 'agent', text: changeNote(filled) })
  }

  /** The answer of the person, and the summary when it filled a field. */
  #addAnswer(answer: string, filled: readonly string[]) {
    this.#add({
      from: 'person',
      text: answer,
      filled: filled.length ? `Filled: ${filled.join(', ')}` : undefined,
    })
    if (filled.length) this.#add({ from: 'summary', text: '' })
  }

  #takeColours(colours: readonly string[], fill: SetupFill) {
    this.#finish('colours')
    fill.dropColours(colours)
    this.#add({
      from: 'agent',
      text: liveryNote(fill.livery, colourRoles([...new Set(colours.map(hexColour))], fill.livery)),
    })
  }

  drop(colours: readonly string[], fill: SetupFill, base?: Livery): Promise<void> {
    fill.dropColours(colours, base)
    const wasOpen = this.topic !== undefined
    this.#finish('colours')
    this.#say(
      liveryNote(fill.livery, colourRoles([...new Set(colours.map(hexColour))], fill.livery)),
    )
    if (wasOpen) this.#ask()
    return Promise.resolve()
  }

  /** Writes the fields that `found` gives, and gives their names for the `Filled:` line. */
  #fill(found: FoundFields, fill: SetupFill): string[] {
    return [
      ...this.#fillTime(found, fill),
      ...this.#fillAgenda(found, fill),
      ...this.#fillDocuments(found, fill),
    ]
  }

  #fillTime(found: FoundFields, fill: SetupFill): string[] {
    const filled: string[] = []
    if (found.name !== undefined && found.name !== '') {
      fill.setName(found.name)
      this.#finish('name')
      filled.push('Name')
    }
    if (found.date) {
      fill.setDate(found.date)
      this.#date = true
      filled.push('Date')
    }
    if (found.start) {
      fill.setStart(found.start)
      this.#start = true
      filled.push('Start')
    }
    if (found.minutes) {
      fill.setMinutes(found.minutes)
      filled.push('Length')
    }
    if (found.zone) {
      fill.setZone(found.zone)
      filled.push('Time zone')
    }
    if (this.#date && this.#start) this.#finish('time')
    return filled
  }

  #fillAgenda(found: FoundFields, fill: SetupFill): string[] {
    if (!found.agenda) return []
    for (const item of fill.agenda) fill.removeAgendaItem(item.id)
    for (const item of found.agenda) fill.addAgendaItem(item.title, item.minutes)
    this.#finish('agenda')
    const count = found.agenda.length
    return [`Agenda, ${count} item${count === 1 ? '' : 's'}`]
  }

  #fillDocuments(found: FoundFields, fill: SetupFill): string[] {
    for (const document of found.linked) fill.linkDocument(document)
    for (const document of found.made)
      fill.newDocument(document.kind, fromAgenda(document.title, fill.agenda))
    const count = found.linked.length + found.made.length
    if (count === 0) return []
    this.#finish('documents')
    return [`Documents, ${count}${found.made.length ? ` (${found.made.length} new)` : ''}`]
  }
}

/** The fields of a `Filled:` line in words, for example `length and start`. */
function changed(filled: readonly string[]): string {
  const words = filled.map(name => name.split(',')[0]!.toLowerCase())
  return words.length === 1 ? words[0]! : `${words.slice(0, -1).join(', ')} and ${words.at(-1)!}`
}

/** What the agent says after a change of a meeting that is ready. */
const changeNote = (filled: readonly string[]) =>
  `I changed the ${changed(filled)}. Check the meeting when it is right.`

/** What the agent says when it found nothing in an answer. */
function notUnderstood(topic: SetupTopic | undefined): string {
  if (topic === undefined)
    return 'I did not find a change. Name the time, the length, the agenda, a document or colours.'
  return RETRY[topic] ?? 'I did not understand. Try again.'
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
