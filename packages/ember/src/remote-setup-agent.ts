// The setup agent with a model (ADR 0011). Each message of the host goes to the setup agent
// server, with the conversation, the draft and the images. The server streams the reply and the
// changes (`packages/core/src/setup-agent.ts` has the protocol). Each change goes through the
// functions of the form, so the agent can do nothing that the host cannot do in the form.
//
// When the server is not there, refuses or fails, the agent continues with the scripted agent.
import { tracked } from '@glimmer/tracking'
import { AGENT_LIMITS, colourRoles, hexColour, parseAgentEvent } from '@inlay-ts/core'
import type { AgentDraft, AgentEvent, AgentImage, AgentTurn, Livery, SetupOp } from '@inlay-ts/core'
import { kindLabel } from './setup-kinds.ts'
import type { LibraryDocument } from './setup-kinds.ts'
import { liveryNote, ScriptedSetupAgent } from './setup.ts'
import type { SetupAgent, SetupEntry, SetupFill } from './setup.ts'

/** The first thing that the agent says. */
export const REMOTE_INTRO =
  'Tell me about the meeting in your own words: the name, the time, the agenda and the documents. For the colours, give the address of your site or drop a screenshot.'

/** What the agent says when it continues with the scripted agent. */
export const REMOTE_FALLBACK =
  'The agent is not available now. I continue with simple rules: I read times, lists and hex codes, but not sites or images.'

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

type OpOf<Name extends SetupOp['op']> = Extract<SetupOp, { op: Name }>

/** Writes the fields that the change gives. */
function setMeeting(fill: SetupFill, op: OpOf<'meeting'>): void {
  if (op.name !== undefined) fill.setName(op.name)
  if (op.date !== undefined) fill.setDate(op.date)
  if (op.start !== undefined) fill.setStart(op.start)
  if (op.minutes !== undefined) fill.setMinutes(op.minutes)
  if (op.zone !== undefined) fill.setZone(op.zone)
}

function setAgenda(fill: SetupFill, op: OpOf<'agenda'>): void {
  if (op.mode === 'replace') for (const item of fill.agenda) fill.removeAgendaItem(item.id)
  for (const item of op.items) fill.addAgendaItem(item.title, item.minutes)
}

/** Links the document of the library with the id, or makes a new one. */
function addDocument(
  fill: SetupFill,
  op: OpOf<'add_document'>,
  library: readonly LibraryDocument[],
): void {
  const linked = op.doc ? library.find(entry => entry.doc === op.doc) : undefined
  if (linked) fill.linkDocument(linked)
  else fill.newDocument(op.kind, op.title)
}

function setLivery(fill: SetupFill, op: OpOf<'livery'>): void {
  if (op.colours.length > 0) fill.dropColours(op.colours)
  if (op.brand !== undefined) fill.setBrand(op.brand)
}

function removeAgendaItem(fill: SetupFill, op: OpOf<'remove_agenda_item'>): void {
  const item = fill.agenda.find(entry => same(entry.title, op.title))
  if (item) fill.removeAgendaItem(item.id)
}

function removeDocument(fill: SetupFill, op: OpOf<'remove_document'>): void {
  const document = fill.documents.find(entry => same(entry.title, op.title))
  if (document) fill.removeDocument(document.id)
}

/** Applies one change of the agent through the functions of the form. */
export function applyAgentOp(
  fill: SetupFill,
  op: SetupOp,
  library: readonly LibraryDocument[],
): void {
  switch (op.op) {
    case 'meeting':
      return setMeeting(fill, op)
    case 'agenda':
      return setAgenda(fill, op)
    case 'remove_agenda_item':
      return removeAgendaItem(fill, op)
    case 'add_document':
      return addDocument(fill, op, library)
    case 'remove_document':
      return removeDocument(fill, op)
    case 'livery':
      return setLivery(fill, op)
  }
}

/** A name or a title as the protocol takes it. */
const title = (text: string) => text.trim().slice(0, AGENT_LIMITS.title)

/** The title of a document: the name of its kind when it has none. */
const documentTitle = (document: { kind: LibraryDocument['kind']; title: string }) =>
  title(document.title) || kindLabel(document.kind)

/** The most documents of the library in one turn. */
const LIBRARY_LIMIT = 200
/** The most characters of the name of an image. */
const IMAGE_NAME_LIMIT = 200

/** An image as the protocol takes it: a short name, or none. */
function turnImage({ name, ...image }: AgentImage): AgentImage {
  const short = name?.trim().slice(0, IMAGE_NAME_LIMIT)
  return short ? { ...image, name: short } : image
}

/** The draft as the protocol sends it. */
export function agentDraftOf(fill: SetupFill): AgentDraft {
  return {
    name: title(fill.name),
    date: fill.date,
    start: fill.start,
    minutes: Math.min(480, Math.max(5, fill.minutes)),
    zone: fill.zone,
    agenda: fill.agenda.slice(0, AGENT_LIMITS.items).map(item => ({
      title: title(item.title),
      minutes: Math.min(480, Math.max(1, item.minutes)),
    })),
    documents: fill.documents.slice(0, AGENT_LIMITS.items).map(document => ({
      kind: document.kind,
      title: documentTitle(document),
      ...(document.doc ? { doc: document.doc } : {}),
    })),
    livery: {
      brand: title(fill.livery.brand),
      accent: fill.livery.accent,
      background: fill.livery.background,
      foreground: fill.livery.foreground,
    },
  }
}

const hex = (r: number, g: number, b: number) =>
  `#${[r, g, b].map(value => Math.round(value).toString(16).padStart(2, '0')).join('')}`

/** A colour with the number of its pixels. */
interface ColourCount {
  count: number
  r: number
  g: number
  b: number
}

/** The sums of the pixels that are not clear, in buckets of near colours. */
function colourBuckets(pixels: Uint8ClampedArray): { buckets: ColourCount[]; total: number } {
  const buckets = new Map<number, ColourCount>()
  let total = 0
  for (let at = 0; at + 3 < pixels.length; at += 4) {
    if (pixels[at + 3]! < 128) continue
    const [r, g, b] = [pixels[at]!, pixels[at + 1]!, pixels[at + 2]!]
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 }
    bucket.count += 1
    bucket.r += r
    bucket.g += g
    bucket.b += b
    buckets.set(key, bucket)
    total += 1
  }
  return { buckets: [...buckets.values()], total }
}

/**
 * The main colours of an image, the most used first: the pixels in RGBA order, as a canvas
 * gives them. A colour must cover 2% of the pixels that are not clear. Near colours are one.
 */
export function mainColours(pixels: Uint8ClampedArray, most = 6): string[] {
  const { buckets, total } = colourBuckets(pixels)
  const found: ColourCount[] = []
  for (const bucket of buckets.sort((a, b) => b.count - a.count)) {
    if (bucket.count < total * 0.02) break
    const colour = {
      r: bucket.r / bucket.count,
      g: bucket.g / bucket.count,
      b: bucket.b / bucket.count,
    }
    const near = found.find(
      entry => Math.hypot(entry.r - colour.r, entry.g - colour.g, entry.b - colour.b) < 24,
    )
    if (near) near.count += bucket.count
    else found.push({ ...colour, count: bucket.count })
  }
  return found
    .sort((a, b) => b.count - a.count)
    .slice(0, most)
    .map(entry => hex(entry.r, entry.g, entry.b))
}

export interface RemoteSetupAgentOptions {
  /** The address of the setup agent server, for example `https://agent.example.com`. */
  url: string
  /** The agent after a failure. Default: a `ScriptedSetupAgent` with the same library. */
  fallback?: SetupAgent
  library?: readonly LibraryDocument[]
  /** The date of today, `YYYY-MM-DD`, on the clock of the host. */
  today?: string
  /** The time zone of the host. Default: the zone of this browser. */
  zone?: string
  fetch?: typeof globalThis.fetch
}

/** What a turn gave so far: the id of the entry of the reply, and if the draft changed. */
interface TurnGave {
  reply?: number
  summary: boolean
}

type TurnEnd = 'ok' | 'fallback'

/**
 * Gives each event of the server to `take`, one JSON value on each line, until `take` ends the
 * turn. Undefined when the server ends with no such event.
 */
async function readEvents(
  reader: ReadableStreamDefaultReader<string>,
  take: (event: AgentEvent) => TurnEnd | undefined,
): Promise<TurnEnd | undefined> {
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) return undefined
    buffer += value
    let line: number
    while ((line = buffer.indexOf('\n')) >= 0) {
      const raw = buffer.slice(0, line).trim()
      buffer = buffer.slice(line + 1)
      const end = raw === '' ? undefined : take(parseAgentEvent(JSON.parse(raw)))
      if (end) {
        await reader.cancel()
        return end
      }
    }
  }
}

/** The first id of an entry of the fallback agent, so the ids do not meet. */
const FALLBACK_IDS = 100_000

const pad = (value: number) => String(value).padStart(2, '0')

export class RemoteSetupAgent implements SetupAgent {
  @tracked own: readonly SetupEntry[] = [{ id: 1, from: 'agent', text: REMOTE_INTRO }]
  @tracked busy = false
  @tracked status: string | undefined
  @tracked fallen = false
  readonly #url: string
  readonly #fallback: SetupAgent
  readonly #library: readonly LibraryDocument[]
  readonly #today: string
  readonly #zone: string
  readonly #fetch: typeof globalThis.fetch
  /** The draft of the last message. `question()` reads what it still needs. */
  @tracked fill: SetupFill | undefined
  #next = 1
  /** Stops the turn in progress. */
  #abort: AbortController | undefined

  constructor(options: RemoteSetupAgentOptions) {
    this.#url = options.url.replace(/\/+$/, '')
    this.#library = options.library ?? []
    const now = new Date()
    this.#today =
      options.today ?? `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
    this.#zone = options.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
    this.#fallback =
      options.fallback ?? new ScriptedSetupAgent({ library: this.#library, today: this.#today })
    this.#fetch = options.fetch ?? ((...args) => globalThis.fetch(...args))
  }

  get takesImages(): boolean {
    return !this.fallen
  }

  /** The conversation: the entries of this agent, then those of the fallback after its intro. */
  get transcript(): readonly SetupEntry[] {
    if (!this.fallen) return this.own
    const after = this.#fallback.transcript
      .slice(1)
      .map(entry => ({ ...entry, id: entry.id + FALLBACK_IDS }))
    return [...this.own, ...after]
  }

  question(): string | undefined {
    if (this.fallen) return this.#fallback.question()
    if (!this.fill) return REMOTE_INTRO
    if (this.fill.missing.length === 0) return undefined
    return [...this.own].reverse().find(entry => entry.from === 'agent')?.text
  }

  #add(entry: Omit<SetupEntry, 'id'>): number {
    this.#next += 1
    this.own = [...this.own, { ...entry, id: this.#next }]
    return this.#next
  }

  #change(id: number, change: (entry: SetupEntry) => SetupEntry) {
    this.own = this.own.map(entry => (entry.id === id ? change(entry) : entry))
  }

  #turn(images: readonly AgentImage[], fill: SetupFill): AgentTurn {
    const messages = this.own
      .filter(entry => (entry.from === 'agent' || entry.from === 'person') && entry.text !== '')
      .map(entry => ({
        role: entry.from === 'person' ? ('host' as const) : ('agent' as const),
        text: entry.text.slice(0, AGENT_LIMITS.text),
      }))
    return {
      // The newest messages, from a message of the host.
      messages: messages.slice(-AGENT_LIMITS.messages),
      images: images.slice(0, AGENT_LIMITS.images).map(turnImage),
      draft: agentDraftOf(fill),
      today: this.#today,
      zone: this.#zone,
      library: this.#library
        .slice(0, LIBRARY_LIMIT)
        .map(entry => ({ doc: entry.doc, kind: entry.kind, title: documentTitle(entry) })),
    }
  }

  async answer(text: string, fill: SetupFill, images: readonly AgentImage[] = []): Promise<void> {
    const message = text.trim()
    if (message === '' && images.length === 0) return
    this.fill = fill
    if (this.fallen) return this.#scripted(message, fill, images)
    this.#addMessage(message, images)
    this.busy = true
    const abort = new AbortController()
    this.#abort = abort
    try {
      const result = await this.#stream(this.#turn(images, fill), fill, abort.signal)
      if (abort.signal.aborted) this.#add({ from: 'agent', text: 'Stopped.' })
      else if (result === 'fallback') await this.#fallBack(message, fill, images)
    } finally {
      this.#endSteps()
      this.#abort = undefined
      this.busy = false
      this.status = undefined
    }
  }

  /** Shows the message of the person, with the names of its images. */
  #addMessage(message: string, images: readonly AgentImage[]) {
    const names = images.map((image, index) => image.name ?? `image ${index + 1}`)
    this.#add({
      from: 'person',
      text: message || 'Use the colours of this image.',
      attached: names.length ? names : undefined,
    })
  }

  /** Stops the turn in progress. The reply so far and the changes so far stay. */
  stop(): void {
    this.#abort?.abort()
  }

  /** Marks each step of the turn done. */
  #endSteps() {
    if (!this.own.some(entry => entry.from === 'step' && entry.done !== true)) return
    this.own = this.own.map(entry =>
      entry.from === 'step' && entry.done !== true ? { ...entry, done: true } : entry,
    )
  }

  /** Sends one turn. Undefined when the server is not there, or when the person stopped. */
  async #send(turn: AgentTurn, signal: AbortSignal): Promise<Response | undefined> {
    try {
      return await this.#fetch(`${this.#url}/turn`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(turn),
        signal,
      })
    } catch {
      return undefined
    }
  }

  /** Runs one turn on the server. `fallback` when the scripted agent must take it. */
  async #stream(turn: AgentTurn, fill: SetupFill, signal: AbortSignal): Promise<TurnEnd> {
    const response = await this.#send(turn, signal)
    if (!response) return signal.aborted ? 'ok' : 'fallback'
    if (!response.body) return 'fallback'
    const gave: TurnGave = { summary: false }
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
    try {
      if ((await readEvents(reader, event => this.#take(event, fill, gave))) === 'ok') return 'ok'
    } catch {
      if (signal.aborted) return 'ok'
    }
    // A failure after a reply or a change keeps them: the scripted agent does not repeat it.
    return gave.reply !== undefined || gave.summary ? 'ok' : 'fallback'
  }

  /** Shows one event of the server. Gives how the turn ends, or undefined when it goes on. */
  #take(event: AgentEvent, fill: SetupFill, gave: TurnGave): TurnEnd | undefined {
    switch (event.type) {
      case 'text':
        this.status = undefined
        this.#endSteps()
        gave.reply ??= this.#add({ from: 'agent', text: '' })
        this.#change(gave.reply, entry => ({ ...entry, text: entry.text + event.text }))
        return undefined
      case 'status':
        this.status = event.text
        this.#endSteps()
        this.#add({ from: 'step', text: event.text })
        return undefined
      case 'op':
        applyAgentOp(fill, event.op, this.#library)
        if (!gave.summary) this.#add({ from: 'summary', text: '' })
        gave.summary = true
        return undefined
      case 'done':
        return 'ok'
      case 'error':
        if (event.fallback) return 'fallback'
        this.#add({ from: 'agent', text: event.message })
        return 'ok'
    }
  }

  async #fallBack(message: string, fill: SetupFill, images: readonly AgentImage[]) {
    this.#add({ from: 'agent', text: REMOTE_FALLBACK })
    this.fallen = true
    await this.#scripted(message, fill, images)
  }

  /** The scripted agent takes the message, and the colours of each image. */
  async #scripted(message: string, fill: SetupFill, images: readonly AgentImage[]): Promise<void> {
    if (message !== '') await this.#fallback.answer(message, fill)
    const colours = images.flatMap(image => image.colours)
    if (colours.length > 0) await this.#fallback.drop(colours, fill)
  }

  async drop(colours: readonly string[], fill: SetupFill, base?: Livery): Promise<void> {
    this.fill = fill
    if (this.fallen) return this.#fallback.drop(colours, fill, base)
    fill.dropColours(colours, base)
    this.#add({
      from: 'agent',
      text: liveryNote(fill.livery, colourRoles([...new Set(colours.map(hexColour))], fill.livery)),
    })
  }
}
