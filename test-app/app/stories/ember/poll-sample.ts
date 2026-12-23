// A poll in memory for the poll stories: the lunch poll of Ana, with the people Ana, Ben and Chi.
import { MemoryAwareness, MemoryMap, Poll } from '@inlay-ts/core'
import type { RecordMap } from '@inlay-ts/core'

export function emptyPoll(): Poll {
  const maps = new Map<string, RecordMap>()
  return new Poll({
    map: name => {
      const map = maps.get(name) ?? new MemoryMap()
      maps.set(name, map)
      return map
    },
  })
}

export function lunchPoll(votes: Record<string, string>): Poll {
  const poll = emptyPoll()
  poll.setup(
    'Which day for lunch?',
    [
      { id: 'tue', label: 'Tuesday' },
      { id: 'thu', label: 'Thursday' },
      { id: 'fri', label: 'Friday' },
    ],
    undefined,
    { creator: { id: 'ana', name: 'Ana Lima' }, hideResults: true },
  )
  for (const [user, option] of Object.entries(votes)) poll.vote(user, option)
  return poll
}

export function people(): MemoryAwareness {
  const awareness = new MemoryAwareness({ id: 'ana', name: 'Ana Lima', color: '#fbbf24' })
  awareness.peer('c1', { user: { id: 'ben', name: 'Ben Okafor', color: '#93c5fd' } })
  awareness.peer('c2', { user: { id: 'chi', name: 'Chidi Mensah', color: '#c4b5fd' } })
  return awareness
}
