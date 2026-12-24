// The people in a document of a demo, from its awareness. A remote state is not trusted, so each
// read checks the user, and a color that is not a hex color is gray.
import { FALLBACK_COLOR } from '@inlay-ts/core'
import type { PeerUser, PresenceAwareness } from '@inlay-ts/core'

const HEX = /^#[0-9a-f]{6}$/i

function readUser(value: unknown): PeerUser | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const { id, name, color } = value as Record<string, unknown>
  if (typeof id !== 'string' || typeof name !== 'string' || name === '') return null
  return { id, name, color: typeof color === 'string' && HEX.test(color) ? color : FALLBACK_COLOR }
}

/** The user of this client, or null before the room sets it. */
export function localUser(awareness: PresenceAwareness): PeerUser | null {
  return readUser(awareness.getStates().get(awareness.clientId)?.['user'])
}

/** The keys of a person: a connection with one of the same keys is the same person. */
function keys(user: PeerUser, state: Record<string, unknown> | undefined): string[] {
  const person = state?.['person']
  return [user.id, `${user.name}\n${user.color}`, ...(typeof person === 'string' ? [person] : [])]
}

/**
 * The people in the document: the user of this client first, then each other person one time,
 * in the order of the awareness.
 *
 * On the relay the id of a user is the id of the connection, and a person has one connection for
 * each open document of a meeting, and one for the call. Each connection of the meet page writes
 * the id of the person in the meeting (`person`), so that id is the person. A connection with no
 * `person` is the person of its name and its colour. The call connection (with a `call` field)
 * has a colour of its own, so a person shows with the colour of a document connection.
 */
export function peopleOf(awareness: PresenceAwareness): PeerUser[] {
  const states = awareness.getStates()
  const self = localUser(awareness)
  const people = self ? [self] : []
  /** The place of each key in `people`, and true for a place that has the user of a call. */
  const places = new Map<string, number>()
  const fromCall: boolean[] = self ? [false] : []
  if (self) for (const key of keys(self, states.get(awareness.clientId))) places.set(key, 0)
  for (const [clientId, state] of states) {
    if (clientId === awareness.clientId) continue
    const user = readUser(state['user'])
    if (!user) continue
    const found = keys(user, state)
    const call = 'call' in state
    const place = found.map(key => places.get(key)).find(index => index !== undefined)
    if (place === undefined) {
      for (const key of found) places.set(key, people.length)
      fromCall.push(call)
      people.push(user)
    } else if (fromCall[place] && !call) {
      for (const key of found) places.set(key, place)
      fromCall[place] = false
      people[place] = user
    }
  }
  return people
}

/** The first character of a name, for an avatar. */
export const initialOf = (name: string): string => (Array.from(name.trim())[0] ?? '').toUpperCase()
