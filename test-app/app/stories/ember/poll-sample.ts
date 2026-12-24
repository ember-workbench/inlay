// A poll in memory for the poll stories, with the sample of the design (docs/design/poll): the
// lunch poll of Joe G, and the six people of the call. `compare.mjs` compares the two.
import { MemoryAwareness, MemoryMap, Poll } from '@inlay-ts/core'
import type { RecordMap } from '@inlay-ts/core'
import { PollDraft } from '@inlay-ts/ember'

const PEOPLE = [
  ['ana', 'Ana M', '#93c5fd'],
  ['ray', 'Ray K', '#c4b5fd'],
  ['sam', 'Sam T', '#f9a8d4'],
  ['lee', 'Lee', '#fdba74'],
  ['mo', 'Mo', '#a7f3d0'],
] as const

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

/** The lunch poll with four votes. */
export function lunchPoll(): Poll {
  const poll = emptyPoll()
  poll.setup(
    'Which day for lunch?',
    [
      { id: 'tue', label: 'Tuesday' },
      { id: 'thu', label: 'Thursday' },
      { id: 'fri', label: 'Friday' },
    ],
    undefined,
    { creator: { id: 'joe', name: 'Joe G' }, hideResults: true },
  )
  for (const user of ['joe', 'ana', 'ray']) poll.vote(user, 'tue')
  poll.vote('sam', 'thu')
  return poll
}

export function people(): MemoryAwareness {
  const awareness = new MemoryAwareness({ id: 'joe', name: 'Joe G', color: '#fbbf24' })
  for (const [id, name, color] of PEOPLE) awareness.peer(id, { user: { id, name, color } })
  return awareness
}

/** The draft of the lunch poll, before it starts. */
export function lunchDraft(): PollDraft {
  const draft = new PollDraft({ writing: true })
  draft.setQuestion('Which day for lunch?')
  for (const label of ['Tuesday', 'Thursday', 'Friday']) {
    const row = draft.options.find(option => option.label === '')
    if (row) draft.setOption(row.id, label)
  }
  return draft
}
