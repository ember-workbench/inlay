// The sample data of the boards of the demos: the lanes, and the colours of the tags and of the
// people. The colours are the colours of the design (docs/design/board).
import type { PeerUser } from '@inlay-ts/core'
import { cardTags, tagField } from '@inlay-ts/ember'
import type { BoardPalette } from '@inlay-ts/ember'
import type { Board, Card } from '@inlay-ts/lattice'

/** A lane of a demo board: its key and its name. */
export interface BoardLane {
  key: string
  label: string
}

/** The lanes of the board demo. */
export const LANES: BoardLane[] = [
  { key: 'todo', label: 'To do' },
  { key: 'doing', label: 'Doing' },
  { key: 'done', label: 'Done' },
]

/** The lanes of the plan that a person presents in the meeting demo. */
export const PLAN_LANES: BoardLane[] = [
  { key: 'next', label: 'Next' },
  { key: 'now', label: 'In progress' },
  { key: 'done', label: 'Done' },
]

export const BOARD_PALETTE = {
  tags: { Docs: '#2563eb', Site: '#d97706', Relay: '#7c3aed', 'Q/A': '#059669' },
  people: {
    'Mara Kim': '#7c3aed',
    'Jo Grant': '#2563eb',
    'Ali Ono': '#b45309',
    'Rui Tan': '#be185d',
  },
} satisfies BoardPalette

/** The tag fields of a new card with the tags `names`: one field for each tag (ADR 0013). */
export function tagsOn(...names: string[]): Record<string, true> {
  return Object.fromEntries(names.map(name => [tagField(name), true]))
}

/** Each value one time, in the order of the alphabet. */
const sorted = (values: Iterable<string>): string[] =>
  [...new Set(values)].sort((a, b) => a.localeCompare(b))

/** The tags that the cards of the board have, in the order of the alphabet. */
export const tagsOf = (cards: readonly Card[]): string[] =>
  sorted(cards.flatMap(card => cardTags(card)))

/** The people that a card can have: the people in the document, and each owner of a card. */
export function ownersOf(cards: readonly Card[], people: readonly PeerUser[]): string[] {
  const owners = cards.map(card => card['assignee']).filter(name => typeof name === 'string')
  return sorted([...people.map(person => person.name), ...owners].filter(Boolean))
}

/**
 * The name of the tag that a person typed: the tag of the board with the same letters, or the text
 * with one space between its words. Empty for a text with no letter.
 */
export function tagNamed(text: string, known: readonly string[]): string {
  const name = text.trim().replace(/\s+/g, ' ')
  return known.find(tag => tag.toLowerCase() === name.toLowerCase()) ?? name
}

const TAG_COLORS = Object.values(BOARD_PALETTE.tags)

/** The colour of a tag that a person made: its letters choose it, so each person sees the same. */
const tagColor = (name: string): string =>
  TAG_COLORS[[...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % TAG_COLORS.length]!

/** The colours of the tags of the cards, and of the people in the document. */
export function paletteOf(cards: readonly Card[], people: readonly PeerUser[]): BoardPalette {
  return {
    tags: {
      ...BOARD_PALETTE.tags,
      ...Object.fromEntries(
        tagsOf(cards)
          .filter(tag => !Object.hasOwn(BOARD_PALETTE.tags, tag))
          .map(tag => [tag, tagColor(tag)]),
      ),
    },
    people: {
      ...BOARD_PALETTE.people,
      ...Object.fromEntries(people.map(({ name, color }) => [name, color])),
    },
  }
}

/**
 * Adds a card to the end of a lane, and gives its id. The id is unique for each person, so two
 * people who add a card at the same time each keep their card. The title has the next number.
 */
export function addCard(cards: Board, lane: string): string {
  const id = crypto.randomUUID()
  cards.add({ id, title: `Card ${cards.items().length + 1}`, status: lane })
  return id
}

/** Adds a card for each title, at the end of a lane. */
export function addCards(cards: Board, lane: string, titles: readonly string[]): void {
  for (const title of titles) cards.add({ id: crypto.randomUUID(), title, status: lane })
}
