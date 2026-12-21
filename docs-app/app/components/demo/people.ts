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

/**
 * The people in the document: the user of this client first, then each other person one time,
 * in the order of the awareness.
 *
 * On the relay the id of a user is the id of the connection, and a person has one connection for
 * each open document of a meeting. So the name with the colour is the person, not the id.
 */
export function peopleOf(awareness: PresenceAwareness): PeerUser[] {
  const self = localUser(awareness)
  const people = self ? [self] : []
  const key = (person: PeerUser) => `${person.name}\n${person.color}`
  const seen = new Set(people.flatMap(person => [person.id, key(person)]))
  for (const [clientId, state] of awareness.getStates()) {
    if (clientId === awareness.clientId) continue
    const user = readUser(state['user'])
    if (!user || seen.has(user.id) || seen.has(key(user))) continue
    seen.add(user.id).add(key(user))
    people.push(user)
  }
  return people
}

/** The first letter of a name, for an avatar. */
export const initialOf = (name: string): string => name.trim().charAt(0).toUpperCase()
