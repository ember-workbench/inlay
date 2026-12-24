// The protocol between the setup page of a meeting and a setup agent that runs on a server
// (ADR 0011). The page sends one turn: the conversation, the draft as it is now and the images
// of the turn. The server streams events: text, a change to the draft (`op`), a status line,
// `done` or `error`. The page applies each `op` through the functions of the form.
//
// Each value that crosses the network goes through a `parse*` function here, on the page and on
// the server. They refuse what does not fit, with an `AgentProtocolError`.
import type { Kind } from './kinds'
import { DEFAULT_LIVERY, hexColour, proposeLivery } from './livery'
import type { Livery } from './livery'

/** A value that does not fit the protocol. */
export class AgentProtocolError extends Error {
  override name = 'AgentProtocolError'
}

/** A kind of document that a meeting can open. */
export type SetupDocumentKind = Exclude<Kind, 'meeting'>

/** The kinds of document that a meeting can open. */
export const SETUP_DOCUMENT_KINDS: readonly SetupDocumentKind[] = [
  'board',
  'sheet',
  'slides',
  'poll',
  'whiteboard',
]

/** The time zones of the setup page. `short` is the name in the time texts. */
export const SETUP_ZONES: readonly { zone: string; label: string; short: string }[] = [
  { zone: 'America/New_York', label: 'Eastern (New York)', short: 'Eastern' },
  { zone: 'America/Chicago', label: 'Central (Chicago)', short: 'Central' },
  { zone: 'America/Denver', label: 'Mountain (Denver)', short: 'Mountain' },
  { zone: 'America/Los_Angeles', label: 'Pacific (Los Angeles)', short: 'Pacific' },
]

/** The limits of one turn. */
export const AGENT_LIMITS = {
  /** The most messages of a conversation. */
  messages: 64,
  /** The most characters of one message. */
  text: 4000,
  /** The most images of one turn. */
  images: 4,
  /** The most bytes of one image. */
  imageBytes: 5 * 1024 * 1024,
  /** The most colours that the page reads from one image. */
  imageColours: 12,
  /** The most items of the agenda, and of the documents. */
  items: 40,
  /** The most characters of a name or a title. */
  title: 120,
} as const

/** The image types that a model reads. */
export const AGENT_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const
export type AgentImageType = (typeof AGENT_IMAGE_TYPES)[number]

/** One message of the conversation. The images of earlier turns are not sent again. */
export interface AgentMessage {
  role: 'host' | 'agent'
  text: string
}

/** A dropped or pasted image of this turn. `colours` are the main colours that the page read. */
export interface AgentImage {
  mediaType: AgentImageType
  /** The bytes, in base64. */
  data: string
  colours: string[]
  name?: string
}

/** A document of the meeting: linked from the library (`doc`), or new. */
export interface AgentDocument {
  kind: SetupDocumentKind
  title: string
  doc?: string
}

/** The draft as the agent sees it. */
export interface AgentDraft {
  name: string
  /** `YYYY-MM-DD`, or empty. */
  date: string
  /** `HH:MM`, 24 hours, or empty. */
  start: string
  minutes: number
  zone: string
  agenda: { title: string; minutes: number }[]
  documents: AgentDocument[]
  livery: Pick<Livery, 'brand' | 'accent' | 'background' | 'foreground'>
}

/** An Inlay document that the meeting can link. */
export interface AgentLibraryDocument {
  doc: string
  kind: SetupDocumentKind
  title: string
}

/** One turn: what the page sends. */
export interface AgentTurn {
  messages: AgentMessage[]
  images: AgentImage[]
  draft: AgentDraft
  /** The date of the host, `YYYY-MM-DD`. */
  today: string
  /** The time zone of the host. */
  zone: string
  library: AgentLibraryDocument[]
}

/** One change to the draft. */
export type SetupOp =
  | {
      op: 'meeting'
      name?: string
      date?: string
      start?: string
      minutes?: number
      zone?: string
    }
  | { op: 'agenda'; mode: 'replace' | 'append'; items: { title: string; minutes: number }[] }
  | { op: 'remove_agenda_item'; title: string }
  | { op: 'add_document'; kind: SetupDocumentKind; title: string; doc?: string }
  | { op: 'remove_document'; title: string }
  | { op: 'livery'; brand?: string; colours: string[] }

/** One event of the stream of a turn. */
export type AgentEvent =
  | { type: 'text'; text: string }
  | { type: 'status'; text: string }
  | { type: 'op'; op: SetupOp }
  | { type: 'done' }
  | { type: 'error'; message: string; fallback: boolean }

/** A field that the meeting still needs. */
export type MissingField = 'name' | 'time' | 'agenda'

// The checks. Each one names the field in its error.

type Fields = Record<string, unknown>

function object(value: unknown, what: string): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new AgentProtocolError(`The ${what} is not an object.`)
  return value as Fields
}

function list(value: unknown, what: string, most: number): unknown[] {
  if (!Array.isArray(value)) throw new AgentProtocolError(`The ${what} is not a list.`)
  if (value.length > most) throw new AgentProtocolError(`The ${what} has more than ${most} items.`)
  return value
}

function text(value: unknown, what: string, most: number, empty = false): string {
  if (typeof value !== 'string') throw new AgentProtocolError(`The ${what} is not text.`)
  const trimmed = value.trim()
  if (!empty && trimmed === '') throw new AgentProtocolError(`The ${what} is empty.`)
  if (trimmed.length > most)
    throw new AgentProtocolError(`The ${what} has more than ${most} characters.`)
  return trimmed
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const START = /^([01]\d|2[0-3]):[0-5]\d$/

function date(value: unknown, what: string): string {
  const match = typeof value === 'string' ? DATE.exec(value) : null
  if (match) {
    const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
    const real = new Date(Date.UTC(year, month - 1, day))
    if (real.getUTCMonth() === month - 1 && real.getUTCDate() === day) return value as string
  }
  throw new AgentProtocolError(`The ${what} is not a date of the form YYYY-MM-DD.`)
}

function start(value: unknown): string {
  if (typeof value === 'string' && START.test(value)) return value
  throw new AgentProtocolError('The start is not a time of the form HH:MM.')
}

function minutes(value: unknown, least: number): number {
  if (typeof value === 'number' && Number.isInteger(value) && value >= least && value <= 480)
    return value
  throw new AgentProtocolError(`The minutes are not a whole number from ${least} to 480.`)
}

function zone(value: unknown): string {
  if (typeof value === 'string' && SETUP_ZONES.some(entry => entry.zone === value)) return value
  throw new AgentProtocolError(
    `The zone is not one of ${SETUP_ZONES.map(entry => entry.zone).join(', ')}.`,
  )
}

// The host and the draft have the zone of the browser, for example America/Toronto: any zone that
// Intl knows. Only the changes of the model keep to SETUP_ZONES.
function anyZone(value: unknown): string {
  if (typeof value === 'string' && value !== '') {
    try {
      new Intl.DateTimeFormat('en', { timeZone: value })
      return value
    } catch {
      // Not a zone: the error below.
    }
  }
  throw new AgentProtocolError('The zone is not a time zone, for example America/New_York.')
}

function kind(value: unknown): SetupDocumentKind {
  if (SETUP_DOCUMENT_KINDS.includes(value as SetupDocumentKind)) return value as SetupDocumentKind
  throw new AgentProtocolError(`The kind is not one of ${SETUP_DOCUMENT_KINDS.join(', ')}.`)
}

function colour(value: unknown): string {
  try {
    return hexColour(String(value))
  } catch {
    throw new AgentProtocolError(`The colour "${String(value)}" is not of the form #rrggbb.`)
  }
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

/** The number of bytes of base64 text. The `=` at the end are no bytes. */
function bytesOf(data: string): number {
  return Math.floor((data.replace(/=+$/, '').length * 3) / 4)
}

function image(value: unknown): AgentImage {
  const fields = object(value, 'image')
  if (!AGENT_IMAGE_TYPES.includes(fields['mediaType'] as AgentImageType))
    throw new AgentProtocolError(`The image type is not one of ${AGENT_IMAGE_TYPES.join(', ')}.`)
  const data = fields['data']
  if (typeof data !== 'string' || !BASE64.test(data))
    throw new AgentProtocolError('The image is not base64.')
  if (bytesOf(data) > AGENT_LIMITS.imageBytes)
    throw new AgentProtocolError('The image is larger than 5 MB.')
  const parsed: AgentImage = {
    mediaType: fields['mediaType'] as AgentImageType,
    data,
    colours: list(fields['colours'] ?? [], 'colours of the image', AGENT_LIMITS.imageColours).map(
      colour,
    ),
  }
  if (fields['name'] !== undefined) parsed.name = text(fields['name'], 'image name', 200)
  return parsed
}

function agendaItem(value: unknown): { title: string; minutes: number } {
  const fields = object(value, 'agenda item')
  return {
    title: text(fields['title'], 'agenda item', AGENT_LIMITS.title),
    minutes: minutes(fields['minutes'], 1),
  }
}

function document(value: unknown): AgentDocument {
  const fields = object(value, 'document')
  const parsed: AgentDocument = {
    kind: kind(fields['kind']),
    title: text(fields['title'], 'document title', AGENT_LIMITS.title),
  }
  if (fields['doc'] !== undefined) parsed.doc = text(fields['doc'], 'document id', 200)
  return parsed
}

/** A value that the draft can have as an empty text: empty also when it is not there. */
function orEmpty(value: unknown, read: (value: unknown) => string): string {
  return value === '' || value === undefined ? '' : read(value)
}

function draftLivery(fields: Fields): AgentDraft['livery'] {
  return {
    brand: text(fields['brand'] ?? '', 'brand', AGENT_LIMITS.title, true),
    accent: colour(fields['accent']),
    background: colour(fields['background']),
    foreground: colour(fields['foreground']),
  }
}

/** Checks the draft of a turn. */
export function parseAgentDraft(value: unknown): AgentDraft {
  const fields = object(value, 'draft')
  const livery = object(fields['livery'], 'livery')
  return {
    name: text(fields['name'] ?? '', 'name', AGENT_LIMITS.title, true),
    date: orEmpty(fields['date'], value => date(value, 'date')),
    start: orEmpty(fields['start'], start),
    minutes: minutes(fields['minutes'], 5),
    zone: anyZone(fields['zone']),
    agenda: list(fields['agenda'] ?? [], 'agenda', AGENT_LIMITS.items).map(agendaItem),
    documents: list(fields['documents'] ?? [], 'documents', AGENT_LIMITS.items).map(document),
    livery: draftLivery(livery),
  }
}

function message(value: unknown): AgentMessage {
  const fields = object(value, 'message')
  if (fields['role'] !== 'host' && fields['role'] !== 'agent')
    throw new AgentProtocolError('The role of a message is not "host" or "agent".')
  return { role: fields['role'], text: text(fields['text'], 'message', AGENT_LIMITS.text) }
}

/** The messages of a turn: the last one is from the host. */
function conversation(value: unknown): AgentMessage[] {
  if (Array.isArray(value) && value.length > AGENT_LIMITS.messages)
    throw new AgentProtocolError(
      `The conversation has more than ${AGENT_LIMITS.messages} messages.`,
    )
  const messages = list(value, 'conversation', AGENT_LIMITS.messages).map(message)
  if (messages.at(-1)?.role !== 'host')
    throw new AgentProtocolError('The last message of the conversation is not from the host.')
  return messages
}

function dateOfToday(value: unknown): string {
  try {
    return date(value, 'today')
  } catch {
    throw new AgentProtocolError('The date of today is not of the form YYYY-MM-DD.')
  }
}

function turnImages(value: unknown): AgentImage[] {
  if (Array.isArray(value) && value.length > AGENT_LIMITS.images)
    throw new AgentProtocolError(`A turn has ${AGENT_LIMITS.images} images or fewer.`)
  return list(value, 'images', AGENT_LIMITS.images).map(image)
}

function libraryDocument(value: unknown): AgentLibraryDocument {
  const { doc, kind, title } = document(value)
  if (doc === undefined) throw new AgentProtocolError('A library document has no id.')
  return { doc, kind, title }
}

/** Checks a turn, as the server gets it. */
export function parseAgentTurn(value: unknown): AgentTurn {
  const fields = object(value, 'turn')
  const messages = conversation(fields['messages'])
  const today = dateOfToday(fields['today'])
  return {
    messages,
    images: turnImages(fields['images'] ?? []),
    draft: parseAgentDraft(fields['draft']),
    today,
    zone: anyZone(fields['zone']),
    library: list(fields['library'] ?? [], 'library', 200).map(libraryDocument),
  }
}

// One change to the draft. Each function keeps only the fields that are there.

function meetingOp(fields: Fields): SetupOp {
  const op: SetupOp = { op: 'meeting' }
  if (fields['name'] !== undefined) op.name = text(fields['name'], 'name', AGENT_LIMITS.title)
  if (fields['date'] !== undefined) op.date = date(fields['date'], 'date')
  if (fields['start'] !== undefined) op.start = start(fields['start'])
  if (fields['minutes'] !== undefined) op.minutes = minutes(fields['minutes'], 5)
  if (fields['zone'] !== undefined) op.zone = zone(fields['zone'])
  return op
}

function agendaOp(fields: Fields): SetupOp {
  const mode = fields['mode']
  if (mode !== 'replace' && mode !== 'append')
    throw new AgentProtocolError('The mode of the agenda is not "replace" or "append".')
  const items = list(fields['items'], 'agenda', AGENT_LIMITS.items).map(agendaItem)
  return { op: 'agenda', mode, items }
}

function liveryOp(fields: Fields): SetupOp {
  const colours = list(fields['colours'], 'colours', AGENT_LIMITS.imageColours).map(colour)
  const op: SetupOp = { op: 'livery', colours }
  if (fields['brand'] !== undefined) op.brand = text(fields['brand'], 'brand', 60)
  return op
}

/** Checks one change to the draft. */
export function parseSetupOp(value: unknown): SetupOp {
  const fields = object(value, 'change')
  switch (fields['op']) {
    case 'meeting':
      return meetingOp(fields)
    case 'agenda':
      return agendaOp(fields)
    case 'remove_agenda_item':
      return { op: 'remove_agenda_item', title: text(fields['title'], 'title', AGENT_LIMITS.title) }
    case 'add_document':
      return { op: 'add_document', ...document(fields) }
    case 'remove_document':
      return { op: 'remove_document', title: text(fields['title'], 'title', AGENT_LIMITS.title) }
    case 'livery':
      return liveryOp(fields)
    default:
      throw new AgentProtocolError(`The op "${String(fields['op'])}" is not known.`)
  }
}

/** The text of an event. A piece of a reply that streams keeps its spaces. */
function eventText(value: unknown): string {
  if (typeof value !== 'string') throw new AgentProtocolError('The text is not text.')
  if (value.length > 20000) throw new AgentProtocolError('The text has more than 20000 characters.')
  return value
}

/** Checks one event of the stream. */
export function parseAgentEvent(value: unknown): AgentEvent {
  const fields = object(value, 'event')
  switch (fields['type']) {
    case 'text':
    case 'status':
      return { type: fields['type'], text: eventText(fields['text']) }
    case 'op':
      return { type: 'op', op: parseSetupOp(fields['op']) }
    case 'done':
      return { type: 'done' }
    case 'error':
      return {
        type: 'error',
        message: text(fields['message'], 'message', 500),
        fallback: fields['fallback'] === true,
      }
    default:
      throw new AgentProtocolError(`The event "${String(fields['type'])}" is not known.`)
  }
}

/** A new draft, as the setup page starts it. */
export function emptyAgentDraft(): AgentDraft {
  return {
    name: '',
    date: '',
    start: '',
    minutes: 30,
    zone: 'America/New_York',
    agenda: [],
    documents: [],
    livery: {
      brand: DEFAULT_LIVERY.brand,
      accent: DEFAULT_LIVERY.accent,
      background: DEFAULT_LIVERY.background,
      foreground: DEFAULT_LIVERY.foreground,
    },
  }
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** The agenda after the change `op`, with the most items that a draft can have. */
function changedAgenda(
  agenda: AgentDraft['agenda'],
  op: Extract<SetupOp, { op: 'agenda' }>,
): AgentDraft['agenda'] {
  return [...(op.mode === 'append' ? agenda : []), ...op.items].slice(0, AGENT_LIMITS.items)
}

/** The colours that the livery module proposes for the colours of `op`, on the livery of a draft. */
function changedLivery(
  before: AgentDraft['livery'],
  op: Extract<SetupOp, { op: 'livery' }>,
): AgentDraft['livery'] {
  const { livery } = proposeLivery(op.colours, { ...DEFAULT_LIVERY, ...before })
  return {
    brand: op.brand ?? before.brand,
    accent: livery.accent,
    background: livery.background,
    foreground: livery.foreground,
  }
}

/** The draft after one change. The server applies each change to its copy, as the page does. */
export function applySetupOp(draft: AgentDraft, op: SetupOp): AgentDraft {
  switch (op.op) {
    case 'meeting': {
      const { op: _, ...change } = op
      return { ...draft, ...change }
    }
    case 'agenda':
      return { ...draft, agenda: changedAgenda(draft.agenda, op) }
    case 'remove_agenda_item':
      return { ...draft, agenda: draft.agenda.filter(item => !same(item.title, op.title)) }
    case 'add_document': {
      const { op: _, ...doc } = op
      return { ...draft, documents: [...draft.documents, doc].slice(0, AGENT_LIMITS.items) }
    }
    case 'remove_document':
      return { ...draft, documents: draft.documents.filter(doc => !same(doc.title, op.title)) }
    case 'livery':
      return { ...draft, livery: changedLivery(draft.livery, op) }
  }
}

/** What the meeting still needs before the room can open. */
export function missingFields(draft: AgentDraft): MissingField[] {
  const missing: MissingField[] = []
  if (draft.name === '') missing.push('name')
  if (draft.date === '' || draft.start === '') missing.push('time')
  if (draft.agenda.length === 0) missing.push('agenda')
  return missing
}

const PRIVATE_SUFFIX = /(?:(?:^|\.)(?:localhost|local|internal|lan|home|corp|intranet)|\.)$/i
/** The dot of the root: `example.com.` is the same name as `example.com`. */
const ROOT_DOT = /\.$/
const IP_LITERAL = /^(?:\d{1,3}(?:\.\d{1,3}){3}|\[[0-9a-f:.]+\])$/i

/** The address in `raw`, https when it has no scheme, or undefined. */
function siteUrl(raw: string): URL | undefined {
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`)
  } catch {
    return undefined
  }
}

const WEB_PROTOCOLS = ['http:', 'https:']
/** The port of the scheme is empty. */
const WEB_PORTS = ['', '80', '443']

/** True for a name with a dot that is not private, and that is not an IP address. */
function isPublicName(hostname: string): boolean {
  const host = hostname.replace(ROOT_DOT, '')
  return host.includes('.') && !IP_LITERAL.test(host) && !PRIVATE_SUFFIX.test(host)
}

/**
 * The address of a public site, or undefined. A host with no dot, a private suffix, an IP
 * literal, credentials or a port other than 80 and 443 is refused. The server also checks the
 * addresses that the name resolves to.
 */
export function publicSiteAddress(value: string): URL | undefined {
  const url = siteUrl(value.trim())
  if (!url || !WEB_PROTOCOLS.includes(url.protocol) || !WEB_PORTS.includes(url.port))
    return undefined
  if (url.username !== '' || url.password !== '') return undefined
  return isPublicName(url.hostname) ? url : undefined
}
