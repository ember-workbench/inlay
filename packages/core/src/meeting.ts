// Meetings (Track B of the meetings plan, ADR 0006). A meeting is a set of maps in one document:
// the title and the tenant, the agenda, the chat, the transcript, the raised hands, the
// reactions, the documents that are open in the meeting, the presenter, the roles and the
// requests of the hosts. Media is never in the document: the call carries it. The transcript is
// text that a transcriber of each person makes from the microphone of that person.
//
// The host checks here are client checks only, as for a poll. A client can write any value into
// the document. The server enforces the host controls in work item WI-B3, not here.
import { KINDS } from './kinds'
import type { Kind } from './kinds'
import { Records } from './records'
import { roomLivery, roomLiveryValue } from './livery'
import type { Livery } from './livery'
import type { JsonObject, JsonValue, RecordMap } from './map'
import type { Place } from './records'

/** The parts of a Dovetail `DocHandle` that a meeting uses. */
export interface MeetingHandle {
  map(name: string): RecordMap
}

/** The maps of a meeting. Each name starts with `meeting:` (G13). */
export const MEETING_MAPS = Object.freeze({
  info: 'meeting:info',
  agenda: 'meeting:agenda',
  chat: 'meeting:chat',
  transcript: 'meeting:transcript',
  hands: 'meeting:hands',
  reactions: 'meeting:reactions',
  documents: 'meeting:documents',
  roles: 'meeting:roles',
  requests: 'meeting:requests',
  present: 'meeting:present',
  people: 'meeting:people',
})

/**
 * The colours of the people of a meeting, in the order in which they joined. White text on each
 * one passes 4.5:1, also at the size of a small label.
 */
export const PERSON_COLOURS: readonly string[] = Object.freeze([
  '#2a6583',
  '#8f5f14',
  '#35704d',
  '#7a4b8f',
  '#a04a3c',
  '#4c5fa3',
  '#6b6414',
  '#8a4568',
])

/** The most characters in one chat message. */
export const CHAT_LIMIT = 2000

/** The most characters in one line of the transcript. */
export const TRANSCRIPT_LIMIT = 2000

/** The time in ms that a reader shows a reaction. */
export const REACTION_MS = 10_000

/** The reactions. The document keeps the id; the component shows a symbol and a name. */
export const REACTIONS = Object.freeze([
  'thumbs-up',
  'clap',
  'laugh',
  'heart',
  'party',
  'surprise',
] as const)

export type ReactionId = (typeof REACTIONS)[number]

/** A role in a meeting. A person with no role is a guest. */
export type MeetingRole = 'host' | 'cohost'

/** The operations that only a host or a co-host requests. */
export const REQUEST_TYPES = Object.freeze(['admit', 'remove', 'mute'] as const)

export type MeetingRequestType = (typeof REQUEST_TYPES)[number]

export interface MeetingInfo {
  title: string
  /** The tenant id of the meeting (DEC-9). Each record of the document is of this tenant. */
  tenant: string
  /**
   * The start, as a date and a time on the wall clock of `zone`: `YYYY-MM-DDTHH:MM`. An old
   * document has no start (added on 2026-12-17).
   */
  start?: string
  /** The length of the meeting in minutes: a whole number over 0. */
  minutes?: number
  /** The IANA time zone of `start`, for example `America/New_York`. */
  zone?: string
}

/** The time of a meeting: the start, the length and the time zone (2026-12-17). */
export interface MeetingTime {
  start: string
  minutes: number
  zone: string
}

export interface AgendaItem {
  id: string
  rank: string
  title: string
  done: boolean
  /** The minutes that the item has in the meeting. An old item has none (2026-12-17). */
  minutes?: number
}

export interface ChatMessage {
  id: string
  user: string
  /** The name of the user when the user wrote the message. */
  name: string
  /** Plain text. A component shows it as text, never as markup. */
  text: string
  /** Milliseconds since 1970, from the clock of the writer. */
  at: number
  /**
   * The id of the document of the meeting that the message is about (2026-12-23), for example a
   * poll that started. A component shows it with a button that opens the document.
   */
  document?: string
}

/** One sentence of one person in the transcript. It has the fields of a chat message. */
export type TranscriptLine = ChatMessage

export interface RaisedHand {
  user: string
  name: string
  at: number
}

export interface Reaction {
  user: string
  name: string
  reaction: ReactionId
  at: number
}

/** A reference to an other Inlay document that is open in the meeting. */
export interface MeetingDocument {
  id: string
  rank: string
  /** The id of the document, as the host app knows it. */
  doc: string
  kind: Kind
  title: string
}

/**
 * The person who presents a document of the meeting (WI-B4). Each other person can follow:
 * the client then shows the same document. The key `current` of `meeting:present` keeps it.
 */
export interface Presentation {
  user: string
  /** The name of the presenter, as the others see it. */
  name: string
  /** The id of the record in `meeting:documents`, not the id of the document itself. */
  document: string
  at: number
}

/** The key of the livery of the room in `meeting:info` (2026-12-17). */
const LIVERY_KEY = 'livery'

/** The key of the presentation in `meeting:present`. */
const PRESENTATION_KEY = 'current'

/** A request of a host or a co-host. The server of WI-B3 does it; the document only keeps it. */
export interface MeetingRequest {
  id: string
  type: MeetingRequestType
  /** The user that the request is for. */
  target: string
  /** The host or co-host that wrote the request. */
  by: string
  at: number
}

type Fields = { [key: string]: JsonValue | undefined }

const objectOf = (value: JsonValue | undefined): Fields | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? value : undefined

const str = (value: JsonValue | undefined): value is string => typeof value === 'string'
const num = (value: JsonValue | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const byTime =
  <T extends { at: number }>(key: (item: T) => string) =>
  (a: T, b: T) =>
    a.at - b.at || (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)

/** The values of `map` that are text records (a chat message, a line), in the order of time. */
function textRecords(map: RecordMap): ChatMessage[] {
  return map
    .entries()
    .flatMap(([key, value]) => {
      const fields = objectOf(value)
      if (!fields) return []
      const { id, user, name, text, at, document } = fields
      if (id !== key || !str(user) || !str(name) || !str(text) || !num(at)) return []
      return [{ id, user, name, text, at, ...(str(document) ? { document } : {}) }]
    })
    .sort(byTime(record => record.id))
}

/** A sort of text record: its name in an error, and the most characters. */
interface TextSort {
  noun: string
  limit: number
}

const CHAT_SORT: TextSort = { noun: 'chat message', limit: CHAT_LIMIT }
const LINE_SORT: TextSort = { noun: 'transcript line', limit: TRANSCRIPT_LIMIT }

/** Writes a text record. Throws for an empty text, a text over `limit`, or an id that exists. */
function addTextRecord(
  map: RecordMap,
  record: ChatMessage,
  { noun, limit }: TextSort,
  origin: unknown,
): void {
  if (record.text.trim() === '') throw new Error(`A ${noun} cannot be empty.`)
  if (record.text.length > limit) {
    throw new Error(`A ${noun} has a limit of ${limit} characters.`)
  }
  if (map.get(record.id) !== undefined) {
    throw new Error(`A ${noun} with the id "${record.id}" exists.`)
  }
  const { id, user, name, text, at, document } = record
  map.set(id, { id, user, name, text, at, ...(document ? { document } : {}) }, origin)
}

const isReaction = (value: unknown): value is ReactionId =>
  (REACTIONS as readonly unknown[]).includes(value)

const isRequestType = (value: unknown): value is MeetingRequestType =>
  (REQUEST_TYPES as readonly unknown[]).includes(value)

const isDocumentKind = (value: unknown): value is Kind =>
  value !== 'meeting' && (KINDS as readonly unknown[]).includes(value)

/** The turn of a person in `meeting:people`: a whole number from 0. */
const isTurn = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0

/** A meeting: the records of one meeting document. */
export class Meeting {
  readonly infoMap: RecordMap
  readonly agendaRecords: Records
  readonly chatMap: RecordMap
  readonly transcriptMap: RecordMap
  readonly handsMap: RecordMap
  readonly reactionsMap: RecordMap
  readonly documentRecords: Records
  readonly rolesMap: RecordMap
  readonly requestsMap: RecordMap
  readonly presentMap: RecordMap
  readonly peopleMap: RecordMap

  constructor(handle: MeetingHandle) {
    this.infoMap = handle.map(MEETING_MAPS.info)
    this.agendaRecords = new Records(handle.map(MEETING_MAPS.agenda))
    this.chatMap = handle.map(MEETING_MAPS.chat)
    this.transcriptMap = handle.map(MEETING_MAPS.transcript)
    this.handsMap = handle.map(MEETING_MAPS.hands)
    this.reactionsMap = handle.map(MEETING_MAPS.reactions)
    this.documentRecords = new Records(handle.map(MEETING_MAPS.documents))
    this.rolesMap = handle.map(MEETING_MAPS.roles)
    this.requestsMap = handle.map(MEETING_MAPS.requests)
    this.presentMap = handle.map(MEETING_MAPS.present)
    this.peopleMap = handle.map(MEETING_MAPS.people)
  }

  /**
   * Writes the title, the tenant id and the host of a new meeting, and the time when the setup
   * has a start, a length and a time zone.
   */
  setup(
    setup: { title: string; tenant: string; host: string } & Partial<MeetingTime>,
    origin?: unknown,
  ): void {
    const { start, minutes, zone } = setup
    const time =
      start !== undefined && minutes !== undefined && zone !== undefined
        ? checkTime({ start, minutes, zone })
        : undefined
    this.infoMap.set('title', setup.title, origin)
    this.infoMap.set('tenant', setup.tenant, origin)
    if (time) this.setTime(time, origin)
    this.rolesMap.set(setup.host, 'host', origin)
  }

  /** Writes the start, the length and the time zone. Throws for a value that is not valid. */
  setTime(time: MeetingTime, origin?: unknown): void {
    const { start, minutes, zone } = checkTime(time)
    this.infoMap.set('start', start, origin)
    this.infoMap.set('minutes', minutes, origin)
    this.infoMap.set('zone', zone, origin)
  }

  /**
   * Writes the livery of the room into the key `livery` of `meeting:info` (2026-12-17): the
   * brand, the five colours, the corners and the font. Throws for a value that a reader would
   * not take, and then writes nothing.
   */
  setLivery(livery: Livery, origin?: unknown): void {
    this.infoMap.set(LIVERY_KEY, { ...roomLiveryValue(livery) }, origin)
  }

  /**
   * The livery of the room, or undefined when the meeting has none or when a value is not valid.
   * A page puts it in a style, and each person can write the document, so it reads only hex
   * colours and the corners and the fonts of the setup page (`roomLivery`).
   */
  livery(): Livery | undefined {
    return roomLivery(this.infoMap.get(LIVERY_KEY))
  }

  info(): MeetingInfo {
    const title = this.infoMap.get('title')
    const tenant = this.infoMap.get('tenant')
    const start = this.infoMap.get('start')
    const minutes = this.infoMap.get('minutes')
    const zone = this.infoMap.get('zone')
    const info: MeetingInfo = { title: str(title) ? title : '', tenant: str(tenant) ? tenant : '' }
    if (str(start) && START.test(start)) info.start = start
    if (isMinutes(minutes)) info.minutes = minutes
    if (str(zone) && zone.trim() !== '') info.zone = zone
    return info
  }

  // The agenda: ranked records of `meeting:agenda`.

  agendaItems(): AgendaItem[] {
    return this.agendaRecords.children(null).flatMap(record => {
      const { id, rank, title, done, minutes } = record
      if (!str(title)) return []
      const item: AgendaItem = { id, rank, title, done: done === true }
      if (isMinutes(minutes)) item.minutes = minutes
      return [item]
    })
  }

  /** Adds an item, with its minutes or with none. Throws for minutes that are not valid. */
  addAgendaItem(
    item: { id: string; title: string; minutes?: number | undefined },
    place: Place = {},
    origin?: unknown,
  ): void {
    const title = checkTitle(item.title)
    const fields: JsonObject = { id: item.id, title, done: false }
    if (item.minutes !== undefined) fields['minutes'] = checkMinutes(item.minutes)
    this.agendaRecords.put({ ...fields, id: item.id }, place, origin)
  }

  /** Sets the minutes of an item, or removes them (null). */
  setAgendaMinutes(id: string, minutes: number | null, origin?: unknown): void {
    this.agendaRecords.patch(
      id,
      { minutes: minutes === null ? null : checkMinutes(minutes) },
      origin,
    )
  }

  renameAgendaItem(id: string, title: string, origin?: unknown): void {
    this.agendaRecords.patch(id, { title: checkTitle(title) }, origin)
  }

  setAgendaDone(id: string, done: boolean, origin?: unknown): void {
    this.agendaRecords.patch(id, { done }, origin)
  }

  moveAgendaItem(id: string, place: Place, origin?: unknown): void {
    this.agendaRecords.move(id, { ...place, parent: null }, origin)
  }

  removeAgendaItem(id: string, origin?: unknown): void {
    this.agendaRecords.remove(id, origin)
  }

  // The chat: one key for each message, in the order of time, then of id.

  messages(): ChatMessage[] {
    return textRecords(this.chatMap)
  }

  /** Adds a message. Throws for an empty message, or for a message over `CHAT_LIMIT`. */
  say(message: ChatMessage, origin?: unknown): void {
    addTextRecord(this.chatMap, message, CHAT_SORT, origin)
  }

  // The transcript: one key for each line, in the order of time, then of id. The key
  // `transcribing` of `meeting:info` is the switch. Each person sees it, so each person knows
  // that the meeting writes the words down.

  /** True while the meeting writes a transcript. */
  transcribing(): boolean {
    return this.infoMap.get('transcribing') === true
  }

  /** Turns the transcript on or off. Only a host or a co-host can (a client check, see WI-B3). */
  setTranscribing(by: string, on: boolean, origin?: unknown): void {
    if (!this.isHost(by)) throw new Error('Only a host or a co-host can change the transcript.')
    this.infoMap.set('transcribing', on, origin)
  }

  transcript(): TranscriptLine[] {
    return textRecords(this.transcriptMap)
  }

  /**
   * Adds a line of one person. Throws while the transcript is off, for an empty line, or for a
   * line over `TRANSCRIPT_LIMIT`. The lines stay when the transcript goes off.
   */
  addLine(line: TranscriptLine, origin?: unknown): void {
    if (!this.transcribing()) throw new Error('The transcript is off.')
    addTextRecord(this.transcriptMap, line, LINE_SORT, origin)
  }

  // Raised hands: the key is the user id, so each user has one hand.

  hands(): RaisedHand[] {
    return this.handsMap
      .entries()
      .flatMap(([user, value]) => {
        const fields = objectOf(value)
        if (!fields || !str(fields.name) || !num(fields.at)) return []
        return [{ user, name: fields.name, at: fields.at }]
      })
      .sort(byTime(hand => hand.user))
  }

  hasHand(user: string): boolean {
    return this.hands().some(hand => hand.user === user)
  }

  raiseHand(hand: RaisedHand, origin?: unknown): void {
    this.handsMap.set(hand.user, { name: hand.name, at: hand.at }, origin)
  }

  lowerHand(user: string, origin?: unknown): void {
    this.handsMap.delete(user, origin)
  }

  // Reactions: one key for each user. A new reaction replaces the old one. A reader shows a
  // reaction for `REACTION_MS` from its time, on the clock of the reader. Only the user writes
  // or clears the key of the user, so a clear never removes a newer reaction of a different user.

  /** The reactions to show at `now`, in the order of time. */
  reactions(now: number): Reaction[] {
    return this.reactionsMap
      .entries()
      .flatMap(([user, value]) => {
        const fields = objectOf(value)
        if (!fields || !str(fields.name) || !num(fields.at) || !isReaction(fields.reaction)) {
          return []
        }
        const age = now - fields.at
        if (age >= REACTION_MS || age <= -REACTION_MS) return []
        return [{ user, name: fields.name, reaction: fields.reaction, at: fields.at }]
      })
      .sort(byTime(reaction => reaction.user))
  }

  react(reaction: Reaction, origin?: unknown): void {
    if (!isReaction(reaction.reaction)) {
      throw new Error(`"${String(reaction.reaction)}" is not a reaction.`)
    }
    const { name, at } = reaction
    this.reactionsMap.set(reaction.user, { name, reaction: reaction.reaction, at }, origin)
  }

  /** Removes the reaction of `user`. A client calls it for its own user only. */
  clearReaction(user: string, origin?: unknown): void {
    if (this.reactionsMap.get(user) !== undefined) this.reactionsMap.delete(user, origin)
  }

  // The documents of the meeting: ranked records of `meeting:documents`.

  documents(): MeetingDocument[] {
    return this.documentRecords.children(null).flatMap(record => {
      const { id, rank, doc, kind, title } = record
      return str(doc) && str(title) && isDocumentKind(kind) ? [{ id, rank, doc, kind, title }] : []
    })
  }

  /** Opens a document in the meeting. Throws for a kind that is not a kind, or for a meeting. */
  openDocument(
    document: { id: string; doc: string; kind: Kind; title: string },
    place: Place = {},
    origin?: unknown,
  ): void {
    if (document.kind === 'meeting') throw new Error('A meeting cannot open in a meeting.')
    if (!isDocumentKind(document.kind)) {
      throw new Error(`"${String(document.kind)}" is not a kind of document.`)
    }
    const { id, doc, kind, title } = document
    this.documentRecords.put({ id, doc, kind, title }, { ...place, parent: null }, origin)
  }

  /** Changes the title of an open document. Throws for an empty title, or an id that is not open. */
  renameDocument(id: string, title: string, origin?: unknown): void {
    if (title.trim() === '') throw new Error('A document needs a title.')
    this.documentRecords.patch(id, { title: title.trim() }, origin)
  }

  closeDocument(id: string, origin?: unknown): void {
    this.documentRecords.remove(id, origin)
  }

  // Presenting (WI-B4): one key, so two presents at the same time converge to one presenter.

  /** The presentation, or null. A presentation of a closed document is null. */
  presentation(): Presentation | null {
    const fields = objectOf(this.presentMap.get(PRESENTATION_KEY))
    if (!fields) return null
    const { user, name, document, at } = fields
    if (!str(user) || !str(name) || !str(document) || !num(at)) return null
    if (!this.documents().some(open => open.id === document)) return null
    return { user, name, document, at }
  }

  /**
   * Shows the open document `document` to each person who follows. The new presenter replaces
   * the old one. Throws for a document that is not open in the meeting.
   */
  present(presentation: Presentation, origin?: unknown): void {
    const { user, name, document, at } = presentation
    if (!this.documents().some(open => open.id === document)) {
      throw new Error(`The document "${document}" is not open in the meeting.`)
    }
    this.presentMap.set(PRESENTATION_KEY, { user, name, document, at }, origin)
  }

  /** Stops the presentation of `user`. It does nothing when an other person presents. */
  stopPresenting(user: string, origin?: unknown): void {
    const fields = objectOf(this.presentMap.get(PRESENTATION_KEY))
    if (fields?.user === user) this.presentMap.delete(PRESENTATION_KEY, origin)
  }

  // The clock of the call.

  /** The time at which the call started, or undefined while nobody was in a call. */
  startedAt(): number | undefined {
    const at = this.infoMap.get('began')
    return typeof at === 'number' && Number.isFinite(at) ? at : undefined
  }

  /** The first person in an empty call starts the clock at `at`. */
  startClock(at: number, origin?: unknown): void {
    this.infoMap.set('began', at, origin)
  }

  /** The time at which the room of the meeting opened, or undefined for a meeting of before. */
  openedAt(): number | undefined {
    const at = this.infoMap.get('opened')
    return typeof at === 'number' && Number.isFinite(at) ? at : undefined
  }

  /** The person who makes the room writes the time `at` at which it opened. */
  markOpened(at: number, origin?: unknown): void {
    this.infoMap.set('opened', at, origin)
  }

  // Roles: the key is the user id.

  roles(): { user: string; role: MeetingRole }[] {
    return this.rolesMap
      .entries()
      .flatMap(([user, role]): { user: string; role: MeetingRole }[] =>
        role === 'host' || role === 'cohost' ? [{ user, role }] : [],
      )
      .sort((a, b) => (a.user < b.user ? -1 : a.user > b.user ? 1 : 0))
  }

  roleOf(user: string): MeetingRole | null {
    const role = this.rolesMap.get(user)
    return role === 'host' || role === 'cohost' ? role : null
  }

  /** True for a host or a co-host. */
  isHost(user: string): boolean {
    return this.roleOf(user) !== null
  }

  /** Gives `user` a role, or removes it (null). Only a host can (a client check, see WI-B3). */
  setRole(by: string, user: string, role: MeetingRole | null, origin?: unknown): void {
    if (this.roleOf(by) !== 'host') throw new Error('Only a host can change a role.')
    if (role === null) this.rolesMap.delete(user, origin)
    else this.rolesMap.set(user, role, origin)
  }

  // The colours of the people: the key is the user id, and the value is the turn of the person.

  /**
   * Gives `user` a turn, so the person has one colour in the call and in each document. A person
   * who joins again keeps the turn. The map has no name and no time.
   */
  join(user: string, origin?: unknown): void {
    if (this.#turn(user) !== undefined) return
    const turns = this.peopleMap.entries().flatMap(([, turn]) => (isTurn(turn) ? [turn] : []))
    this.peopleMap.set(user, turns.length === 0 ? 0 : Math.max(...turns) + 1, origin)
  }

  #turn(user: string): number | undefined {
    const turn = this.peopleMap.get(user)
    return isTurn(turn) ? turn : undefined
  }

  /**
   * The colour of `user`, or undefined for a person who has no turn. Two people who join at the
   * same time can write the same turn: their ids then give the order, so each one has a colour
   * of their own on each client.
   */
  colourOf(user: string): string | undefined {
    const own = this.#turn(user)
    if (own === undefined) return undefined
    const before = this.peopleMap
      .entries()
      .filter(([id, turn]) => isTurn(turn) && (turn < own || (turn === own && id < user))).length
    return PERSON_COLOURS[before % PERSON_COLOURS.length]
  }

  /**
   * The colour that `user` has, or gets with `join` now. The join screen shows it before the person
   * has a turn. When an other person joins first, the turn and the colour are the next ones.
   */
  colourToBe(user: string): string {
    const own = this.colourOf(user)
    const turns = this.peopleMap.entries().filter(([, turn]) => isTurn(turn)).length
    return own ?? PERSON_COLOURS[turns % PERSON_COLOURS.length]!
  }

  // Requests of the hosts: one key for each request.

  requests(): MeetingRequest[] {
    return this.requestsMap
      .entries()
      .flatMap(([key, value]) => {
        const fields = objectOf(value)
        if (!fields) return []
        const { id, type, target, by, at } = fields
        if (id !== key || !isRequestType(type) || !str(target) || !str(by) || !num(at)) return []
        return [{ id, type, target, by, at }]
      })
      .sort(byTime(request => request.id))
  }

  requestsFor(target: string): MeetingRequest[] {
    return this.requests().filter(request => request.target === target)
  }

  /**
   * Writes a request to admit, remove or mute `target`. Only a host or a co-host can (a client
   * check). The request does nothing by itself: the server of WI-B3 enforces it.
   */
  request(
    by: string,
    request: { id: string; type: MeetingRequestType; target: string; at: number },
    origin?: unknown,
  ): void {
    if (!isRequestType(request.type)) {
      throw new Error(`"${String(request.type)}" is not a request of a host.`)
    }
    if (!this.isHost(by)) throw new Error('Only a host or a co-host can make this request.')
    const { id, type, target, at } = request
    const value: JsonObject = { id, type, target, by, at }
    this.requestsMap.set(id, value, origin)
  }

  /** Removes a request that is done, or that the target saw. */
  resolveRequest(id: string, origin?: unknown): void {
    if (this.requestsMap.get(id) !== undefined) this.requestsMap.delete(id, origin)
  }

  /** Calls `listener` at each change of each part of the meeting, local or merged. */
  onChange(listener: () => void): () => void {
    const maps = [
      this.infoMap,
      this.agendaRecords.map,
      this.chatMap,
      this.transcriptMap,
      this.handsMap,
      this.reactionsMap,
      this.documentRecords.map,
      this.rolesMap,
      this.requestsMap,
      this.presentMap,
      this.peopleMap,
    ]
    const stops = maps.map(map => map.onChange(() => listener()))
    return () => stops.forEach(stop => stop())
  }
}

/** The form of a start: a date and a time on the wall clock, `YYYY-MM-DDTHH:MM`. */
const START = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d$/

const isMinutes = (value: JsonValue | undefined): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0

function checkMinutes(minutes: number): number {
  if (!isMinutes(minutes)) throw new Error('The minutes must be a whole number over 0.')
  return minutes
}

function checkTime(time: MeetingTime): MeetingTime {
  if (!START.test(time.start)) throw new Error('The start must be in the form YYYY-MM-DDTHH:MM.')
  if (time.zone.trim() === '') throw new Error('The time zone cannot be empty.')
  return { start: time.start, minutes: checkMinutes(time.minutes), zone: time.zone }
}

function checkTitle(title: string): string {
  if (title.trim() === '') throw new Error('An agenda item needs a title.')
  return title
}
