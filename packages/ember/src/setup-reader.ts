// The reader of the scripted interview agent: it takes a message of the host in plain words, and
// finds the fields of the meeting in it. One message can give all of them: "Q1 planning, 9 pm
// today for an hour. Agenda: intros 10 min, the demo 30. Open a board for notes." It calls no
// model and needs no network.
import type { Kind } from '@inlay-ts/core'
import { DEFAULT_ITEM_MINUTES, HEX_CODE, SETUP_KINDS, SETUP_ZONES } from './setup-kinds.ts'
import type { LibraryDocument } from './setup-kinds.ts'

/** A question of the interview, in the order that the agent asks them. */
export type SetupTopic = 'name' | 'time' | 'agenda' | 'documents' | 'colours'

/** The fields that `readAnswer` found in a message. */
export interface FoundFields {
  name?: string
  /** `YYYY-MM-DD`. */
  date?: string
  /** `HH:MM`, 24 hours. */
  start?: string
  minutes?: number
  zone?: string
  agenda?: { title: string; minutes: number }[]
  /** The documents of the library that the message names. */
  linked: LibraryDocument[]
  /** The new documents that the message asks for. */
  made: { kind: Exclude<Kind, 'meeting'>; title: string }[]
  /** The hex codes of the message. */
  colours: string[]
  /** True when the message says no to the question `topic`, for example "No agenda". */
  skip: boolean
  /** The names of the fields that the message gives, for example `Date`, `Start`. */
  found: string[]
}

/** What `readAnswer` needs to know beside the message. */
export interface ReadContext {
  /** The date of today, `YYYY-MM-DD`, on the clock of the host. */
  today: string
  /** The question that the agent asked last, or undefined when the interview is done. */
  topic: SetupTopic | undefined
  /** The Inlay documents of the host that a meeting can link. */
  library?: readonly LibraryDocument[] | undefined
}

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
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
// Short words that are one letter from the short name of a month, and are not a month.
const NOT_MONTHS = new Set(['now', 'new', 'for', 'and', 'per', 'sec', 'one', 'jam', 'mat'])

const pad = (value: number) => String(value).padStart(2, '0')
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** The number of edits from `a` to `b`: insert, delete, change, or swap two letters. */
function distance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  )
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1)
    }
  }
  return d[a.length]![b.length]!
}

/** The index of the month that `word` names, with a small typing error, or -1. */
function monthOf(word: string): number {
  const lower = word.toLowerCase()
  if (lower.length < 3 || NOT_MONTHS.has(lower)) return -1
  const exact = MONTHS.findIndex(month => month === lower || month.slice(0, 3) === lower)
  if (exact >= 0 || lower === 'sept') return exact >= 0 ? exact : 8
  // "Dev" for "Dec", "Janaury" for "January".
  const near = MONTHS.findIndex(month =>
    lower.length <= 4
      ? distance(lower, month.slice(0, 3)) <= 1 && lower.length === 3
      : distance(lower, month) <= 2,
  )
  return near
}

/** `YYYY-MM-DD` of a date `days` after `date`. */
function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const next = new Date(Date.UTC(y!, m! - 1, d! + days))
  return next.toISOString().slice(0, 10)
}

/** True when the calendar has the date `YYYY-MM-DD`: there is no 31 February. */
function isRealDate(date: string): boolean {
  const at = Date.parse(`${date}T00:00:00Z`)
  return !Number.isNaN(at) && new Date(at).toISOString().slice(0, 10) === date
}

/** The date of `day` of `month` on or after `today`, or in `year`. */
function dateOf(day: number, month: number, today: string, year?: number): string | undefined {
  const date = (y: number) => `${y}-${pad(month + 1)}-${pad(day)}`
  const now = Number(today.slice(0, 4))
  const found = date(year ?? (date(now) >= today ? now : now + 1))
  return isRealDate(found) ? found : undefined
}

interface Match {
  at: number
}

type FoundDate = Match & { date: string }

/** A pattern of a day and a month, with the groups of the day, the month and the year. */
interface DayPattern {
  pattern: RegExp
  day: number
  month: number
}

const DAY_PATTERNS: readonly DayPattern[] = [
  {
    pattern: /\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]{3,})\.?(?:,?\s+(\d{4}))?(?![a-z])/gi,
    day: 1,
    month: 2,
  },
  {
    pattern: /\b([a-z]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?!:)(?:,?\s+(\d{4}))?/gi,
    day: 2,
    month: 1,
  },
]

/** The first day and month of `text` in the form of `pattern`. */
function readDay(text: string, today: string, form: DayPattern): FoundDate | undefined {
  for (const match of text.matchAll(form.pattern)) {
    const month = monthOf(match[form.month]!)
    const year = match[3] === undefined ? undefined : Number(match[3])
    const date = month >= 0 ? dateOf(+match[form.day]!, month, today, year) : undefined
    if (date) return { at: match.index, date }
  }
  return undefined
}

function readRelativeDay(text: string, today: string): FoundDate | undefined {
  const match = /\b(today|tonight|this (?:morning|afternoon|evening)|tomorrow)\b/i.exec(text)
  if (!match) return undefined
  const days = match[1]!.toLowerCase() === 'tomorrow' ? 1 : 0
  return { at: match.index, date: addDays(today, days) }
}

function readWeekday(text: string, today: string): FoundDate | undefined {
  const match = new RegExp(`\\b(next\\s+)?(${DAYS.join('|')})\\b`, 'i').exec(text)
  if (!match) return undefined
  const [y, m, d] = today.split('-').map(Number)
  const now = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay()
  let days = (DAYS.indexOf(match[2]!.toLowerCase()) - now + 7) % 7
  if (days === 0 && match[1]) days = 7
  return { at: match.index, date: addDays(today, days) }
}

/** The date of a message: an ISO date, a day and a month, today, tomorrow, or a weekday. */
function readDate(text: string, today: string): FoundDate | undefined {
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text)
  if (iso && isRealDate(iso[0])) return { at: iso.index, date: iso[0] }
  for (const form of DAY_PATTERNS) {
    const day = readDay(text, today, form)
    if (day) return day
  }
  return readRelativeDay(text, today) ?? readWeekday(text, today)
}

/** `HH:MM` of an hour and its minutes. With no period, an hour of the `evening` is after noon. */
function clock(
  hour: number,
  minute: string | undefined,
  period: string | undefined,
  evening: boolean,
): string | undefined {
  let h = hour
  const p = period?.toLowerCase().replace(/\./g, '') ?? (evening ? 'pm' : undefined)
  if (p === 'pm' && h < 12) h += 12
  if (p === 'am' && h === 12) h = 0
  const m = minute ?? '00'
  return h < 24 && +m < 60 ? `${pad(h)}:${m}` : undefined
}

/** The forms of a start before and after the words `noon` and `midnight`. */
const WITH_PERIOD = /\b(\d{1,2})(?::(\d{2}))?\s*([ap]\.?m\.?)(?![a-z])/i
const AFTER_WORD =
  /\b(?:at|from|to)\s+(\d{1,2})(?::(\d{2}))?\b(?!\s*(?:min|hour|hrs?\b|h\b|st\b|nd\b|rd\b|th\b|[/-]))/i
const WITH_COLON = /\b(\d{1,2}):(\d{2})\b/

/** The start of a message: `9 pm`, `at 10`, `14:30`, `noon`. */
function readStart(text: string): (Match & { start: string }) | undefined {
  const evening = /\b(tonight|this (?:afternoon|evening))\b/i.test(text)
  const read = (pattern: RegExp) => {
    const match = pattern.exec(text)
    const start = match ? clock(+match[1]!, match[2], match[3], evening) : undefined
    return match && start ? { at: match.index, start } : undefined
  }
  const withPeriod = read(WITH_PERIOD)
  if (withPeriod) return withPeriod
  const word = /\b(noon|midday|midnight)\b/i.exec(text)
  if (word)
    return { at: word.index, start: word[1]!.toLowerCase() === 'midnight' ? '00:00' : '12:00' }
  return read(AFTER_WORD) ?? read(WITH_COLON)
}

/** The length of a message, in minutes: `for an hour`, `45 min`, `an hour and a half`. */
function readLength(text: string): (Match & { minutes: number }) | undefined {
  const words: [RegExp, number][] = [
    [/\b(?:an?|one) hour and a half\b/i, 90],
    [/\bhalf an hour\b/i, 30],
  ]
  for (const [pattern, minutes] of words) {
    const match = pattern.exec(text)
    if (match) return { at: match.index, minutes }
  }
  const hours = /\b(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/i.exec(text)
  if (hours) return { at: hours.index, minutes: Math.round(+hours[1]! * 60) }
  const minutes = /\b(\d+)\s*(?:minutes?|mins?)\b/i.exec(text)
  if (minutes && +minutes[1]! > 0) return { at: minutes.index, minutes: +minutes[1]! }
  const hour = /\b(?:an?|one) hour\b/i.exec(text)
  if (hour) return { at: hour.index, minutes: 60 }
  return undefined
}

/** The time zone of a message: `Eastern`, `ET`, `PST`. */
function readZone(text: string): (Match & { zone: string }) | undefined {
  const short: Record<string, string> = { E: 'Eastern', C: 'Central', M: 'Mountain', P: 'Pacific' }
  for (const entry of SETUP_ZONES) {
    const letter = Object.keys(short).find(key => short[key] === entry.short)!
    const match = new RegExp(`\\b(?:${entry.short}|${letter}[SD]?T)\\b`, 'i').exec(text)
    if (match && (match[0].length > 3 || match[0] === match[0].toUpperCase()))
      return { at: match.index, zone: entry.zone }
  }
  return undefined
}

/** The part of a message that is the agenda, and where it is. */
function agendaPart(text: string, topic: SetupTopic | undefined) {
  const label = /\bagenda\s*(?:is|:|-)\s*/i.exec(text)
  if (label) {
    const from = label.index + label[0].length
    const rest = text.slice(from)
    // A list on the next lines ends at a blank line; a list in a sentence ends with the sentence.
    const end = rest.startsWith('\n')
      ? /\n\s*\n/.exec(rest.slice(1))
      : /\.(?:\s+(?=[A-Z])|\s*$)|\n\s*\n/.exec(rest)
    const to = end ? from + (rest.startsWith('\n') ? 1 : 0) + end.index : text.length
    return { at: label.index, text: text.slice(from, to), end: to + (end?.[0].length ?? 0) }
  }
  if (topic === 'agenda') return { at: 0, text, end: text.length }
  return undefined
}

interface ReadItem {
  title: string
  minutes?: number
}

/** Adds the item of `part` to `items`. Minutes alone are those of the item before. */
function readItem(items: ReadItem[], part: string): void {
  const only = /^(\d+)\s*(?:min(?:ute)?s?)?$/i.exec(part)
  const last = items.at(-1)
  if (only && last && last.minutes === undefined) {
    last.minutes = +only[1]!
    return
  }
  const minutes = /^(.*?)[\s:–-]+(\d+)\s*(?:min(?:ute)?s?)?$/i.exec(part)
  if (minutes && minutes[1]!.trim() !== '')
    items.push({ title: minutes[1]!.trim(), minutes: +minutes[2]! })
  else if (!only) items.push({ title: part })
}

/** The items of an agenda: split at lines, commas and semicolons, with `10 min` or `10` at the end. */
function readAgenda(text: string): { title: string; minutes: number }[] {
  const items: ReadItem[] = []
  for (const raw of text.split(/\n|;|,/)) {
    const part = raw
      .trim()
      .replace(/^(?:[-*•]|\d+[.)])\s+/u, '')
      .replace(/\.$/, '')
      .trim()
    if (part !== '') readItem(items, part)
  }
  return items.map(item => ({
    title: capital(item.title),
    minutes: item.minutes ?? DEFAULT_ITEM_MINUTES,
  }))
}

const KIND_WORDS: Record<string, Exclude<Kind, 'meeting'>> = {
  whiteboard: 'whiteboard',
  board: 'board',
  sheet: 'sheet',
  spreadsheet: 'sheet',
  slides: 'slides',
  slide: 'slides',
  deck: 'slides',
  poll: 'poll',
}

/** The new documents of a message: `Open a board for notes`, `a new sheet called Budget`. */
function readMade(text: string): (Match & { kind: Exclude<Kind, 'meeting'>; title: string })[] {
  const kinds = Object.keys(KIND_WORDS).join('|')
  const pattern = new RegExp(
    `\\b(?:(?:open|make|add|create|start|need|want|include|use)\\s+(?:a|an|one)\\s+(?:new\\s+)?|new\\s+)(${kinds})\\b` +
      `(?:\\s+(?:for|called|named|titled|about)\\s+(?:the\\s+|our\\s+)?([^.,;\\n]+))?`,
    'gi',
  )
  return [...text.matchAll(pattern)].map(match => {
    const kind = KIND_WORDS[match[1]!.toLowerCase()]!
    const title = match[2]?.trim()
    const label = SETUP_KINDS.find(entry => entry.kind === kind)!.label
    return { at: match.index, kind, title: title ? capital(title) : label }
  })
}

const SKIP =
  /^\s*(?:no|none|nope|nothing|skip|skip it|later|not now|no thanks|n\/a)\b|\bno (?:agenda|documents?|docs|files|colou?rs)\b|\b(?:usual|default|same|current|our|my)\s+colou?rs\b|\bkeep the colou?rs\b/i

/** Writes the date, the start, the length and the zone of `text` in `found`. Gives their places. */
function readTime(text: string, today: string, found: FoundFields): number[] {
  const marks: number[] = []
  const date = readDate(text, today)
  if (date) {
    found.date = date.date
    marks.push(date.at)
    // "Thursday 14 January": the weekday before the day ends the name too.
    const weekday = new RegExp(`\\b(?:${DAYS.join('|')})\\b`, 'i').exec(text)
    if (weekday) marks.push(weekday.index)
  }
  const start = readStart(text)
  if (start) {
    found.start = start.start
    marks.push(start.at)
  }
  const length = readLength(text)
  if (length) {
    found.minutes = length.minutes
    marks.push(length.at)
  }
  const zone = readZone(text)
  if (zone) found.zone = zone.zone
  return marks
}

/** The documents of the library that `text` names, in the order of the text. */
function readLinked(text: string, library: readonly LibraryDocument[]): LibraryDocument[] {
  const lower = text.toLowerCase()
  return library
    .map(document => ({ document, at: lower.indexOf(document.title.toLowerCase()) }))
    .filter(entry => entry.at >= 0)
    .sort((a, b) => a.at - b.at)
    .map(entry => entry.document)
}

/** The names of the fields that `found` has. */
function foundNames(found: FoundFields): string[] {
  const names: [boolean, string][] = [
    [found.name !== undefined, 'Name'],
    [found.date !== undefined, 'Date'],
    [found.start !== undefined, 'Start'],
    [found.minutes !== undefined, 'Length'],
    [found.zone !== undefined, 'Time zone'],
    [found.agenda !== undefined, 'Agenda'],
    [found.linked.length + found.made.length > 0, 'Documents'],
    [found.colours.length > 0, 'Colours'],
  ]
  return names.filter(([has]) => has).map(([, name]) => name)
}

/** The topics that the host can skip with "no". */
const SKIPPABLE: readonly (SetupTopic | undefined)[] = ['agenda', 'documents', 'colours']

/**
 * Finds the fields of the meeting in a message of the host. `topic` is the question that the
 * agent asked last: a message with no other field is the name when the agent asked for the name,
 * and a list is the agenda when it asked for the agenda.
 */
export function readAnswer(message: string, context: ReadContext): FoundFields {
  const text = message.trim()
  const { today, topic } = context
  const found: FoundFields = { linked: [], made: [], colours: [], skip: false, found: [] }

  const agenda = agendaPart(text, topic)
  // The other fields are in the text that is not the agenda, so "intros 10 min" is no length.
  const rest = agenda ? `${text.slice(0, agenda.at)} ${text.slice(agenda.end)}` : text
  const marks = readTime(rest, today, found)
  if (agenda) {
    const items = readAgenda(agenda.text)
    if (items.length > 0 && !(topic === 'agenda' && SKIP.test(text))) {
      found.agenda = items
      marks.push(agenda.at)
    }
  }

  found.linked = readLinked(rest, context.library ?? [])
  const made = readMade(rest)
  found.made = made.map(({ kind, title }) => ({ kind, title }))
  marks.push(...made.map(entry => entry.at))
  found.colours = text.match(HEX_CODE) ?? []

  found.skip = SKIPPABLE.includes(topic) && SKIP.test(text) && found.colours.length === 0

  found.name = readName(text, topic, marks, found.skip)

  found.found = foundNames(found)
  return found
}

/** `value` without the punctuation, the small words and the quotes around a name. */
const tidyName = (value: string) =>
  value
    .replace(/[\s,.;:—–-]+$/u, '')
    .replace(/\s+(?:on|at|for|is|this|next|from)$/i, '')
    .replace(/^["“'‘]|["”'’]$/gu, '')
    .trim()

/** The name in `text` up to the first sentence end, comma or line end. */
const firstPart = (text: string) => tidyName(text.split(/[,.;\n]/)[0] ?? '')

/**
 * The name of the meeting: after `called` or `named`, or, when the agent asked for the name, the
 * words before the first other field (`Design review tomorrow at 2 pm` gives `Design review`).
 */
function readName(
  text: string,
  topic: SetupTopic | undefined,
  marks: readonly number[],
  skip: boolean,
): string | undefined {
  const called = /\b(?:called|named|titled)\s+(.+)/i.exec(text)
  if (called) {
    const after = called.index + called[0].length - called[1]!.length
    const next = marks.filter(mark => mark > after)
    const end = Math.min(after + called[1]!.length, ...next)
    const name = firstPart(text.slice(after, end))
    if (name !== '') return name
  }
  if (topic !== 'name' || skip) return undefined
  const end = Math.min(text.length, ...marks)
  const name = firstPart(text.slice(0, end))
  if (name === '' || /^(?:a|an|the|our|my)?\s*meeting$/i.test(name)) return undefined
  return name
}
