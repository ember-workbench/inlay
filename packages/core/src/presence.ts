// Selection, view and cursor presence (FR-11, FR-14). Each client writes them to the awareness
// fields `selection`, `view` and `cursor`. Remote states are not trusted, so each read checks
// them, and a color that is not a hex color is gray.
import type { JsonObject, JsonValue } from './map'

/** The parts of a Dovetail `DocAwareness` that presence uses. */
export interface PresenceAwareness {
  readonly clientId: string
  setLocalStateField(field: string, value: JsonValue): void
  getStates(): Map<string, JsonObject>
  onChange(listener: (change: unknown) => void): () => void
}

/** What a person selects: records of a kind, or one field (for example of a form). */
export type Selection = { kind: string; ids: string[] } | { field: string }

/** The user of a client, as the Dovetail presence writes it. */
export interface PeerUser {
  id: string
  name: string
  /** A hex color. */
  color: string
}

/** The value of one presence field of one remote client. */
export interface Peer<T> {
  clientId: string
  user: PeerUser
  value: T
}

/** The color of a person whose color is not a hex color. */
export const FALLBACK_COLOR = '#6b7280'

const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i

const isObject = (value: JsonValue | undefined): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function readUser(value: JsonValue | undefined): PeerUser | undefined {
  if (!isObject(value)) return undefined
  const { id, name, color } = value
  if (typeof id !== 'string' || typeof name !== 'string') return undefined
  return { id, name, color: typeof color === 'string' && HEX.test(color) ? color : FALLBACK_COLOR }
}

function readSelection(value: JsonValue | undefined): Selection | undefined {
  if (!isObject(value)) return undefined
  const { kind, ids, field } = value
  if (typeof field === 'string') return { field }
  if (typeof kind === 'string' && Array.isArray(ids) && ids.every(id => typeof id === 'string')) {
    return { kind, ids: ids as string[] }
  }
  return undefined
}

/** The field `field` of each remote client that has a valid user and a valid value. */
function remote<T>(
  awareness: PresenceAwareness,
  field: string,
  read: (value: JsonValue | undefined) => T | undefined,
): Peer<T>[] {
  const peers: Peer<T>[] = []
  for (const [clientId, state] of awareness.getStates()) {
    if (clientId === awareness.clientId) continue
    const user = readUser(state['user'])
    const value = read(state[field])
    if (user && value !== undefined) peers.push({ clientId, user, value })
  }
  return peers
}

/** Writes the local selection. null removes it. */
export function setSelection(awareness: PresenceAwareness, selection: Selection | null): void {
  awareness.setLocalStateField('selection', selection === null ? null : { ...selection })
}

/** The selection of each remote client. */
export function selections(awareness: PresenceAwareness): Peer<Selection>[] {
  return remote(awareness, 'selection', readSelection)
}

/**
 * Writes the local view: the canvas viewport, the map camera or the slide id. null removes it.
 * The kind limits the writes to 10 each second (FR-11).
 */
export function setView(awareness: PresenceAwareness, view: JsonValue | null): void {
  awareness.setLocalStateField('view', view)
}

/** The view of each remote client. The kind checks the value. */
export function views(awareness: PresenceAwareness): Peer<JsonValue>[] {
  return remote(awareness, 'view', value => (value === null ? undefined : value))
}

/** A point of a canvas, in the units of the canvas (not of the screen). */
export type CursorPoint = { x: number; y: number }

/** Where the pointer of a person is, and the records that the person drags, by id. */
export type Cursor = CursorPoint & { drag?: Record<string, CursorPoint> }

function readPoint(value: JsonValue | undefined): CursorPoint | undefined {
  if (!isObject(value)) return undefined
  const { x, y } = value
  return Number.isFinite(x) && Number.isFinite(y) ? { x: x as number, y: y as number } : undefined
}

function readCursor(value: JsonValue | undefined): Cursor | undefined {
  const point = readPoint(value)
  if (!point || !isObject(value)) return undefined
  if (!isObject(value['drag'])) return point
  const drag: Record<string, CursorPoint> = {}
  for (const [id, at] of Object.entries(value['drag'])) {
    const to = readPoint(at)
    if (to) drag[id] = to
  }
  return { ...point, drag }
}

/** Writes the local cursor. null removes it, for example when the pointer leaves the canvas. */
export function setCursor(awareness: PresenceAwareness, cursor: Cursor | null): void {
  if (cursor === null) return awareness.setLocalStateField('cursor', null)
  const { x, y, drag } = cursor
  awareness.setLocalStateField('cursor', drag ? { x, y, drag } : { x, y })
}

/** The cursor of each remote client. */
export function cursors(awareness: PresenceAwareness): Peer<Cursor>[] {
  return remote(awareness, 'cursor', readCursor)
}

/**
 * The people in the document: the local person first, then each other person one time. A relay
 * can put the id of the connection in the place of the id of the user. So a client that knows the
 * id of its person writes it in the field `person`, and that id wins.
 */
export function peopleHere(awareness: PresenceAwareness): PeerUser[] {
  const states = awareness.getStates()
  const local = states.get(awareness.clientId)
  const others = [...states].flatMap(([id, state]) => (id === awareness.clientId ? [] : [state]))
  return peopleOf(local ? [local, ...others] : others)
}

function peopleOf(states: readonly JsonObject[]): PeerUser[] {
  const people = new Map<string, PeerUser>()
  for (const state of states) {
    const user = readUser(state['user'])
    if (!user) continue
    const id = typeof state['person'] === 'string' ? state['person'] : user.id
    if (!people.has(id)) people.set(id, { ...user, id })
  }
  return [...people.values()]
}

/** Tells the others that this person writes content that they do not see yet, or stops that. */
export function setWriting(awareness: PresenceAwareness, writing: boolean): void {
  awareness.setLocalStateField('writing', writing || null)
}

/** The other people who write content that this person does not see yet. */
export function writers(awareness: PresenceAwareness): PeerUser[] {
  return peopleOf(
    [...awareness.getStates()].flatMap(([id, state]) =>
      id !== awareness.clientId && state['writing'] === true ? [state] : [],
    ),
  )
}
