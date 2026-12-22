// The sample data of the boards of the demos: the lanes, and the colours of the tags and of the
// people. The colours are the colours of the design (docs/design/board).
import { tagField } from '@inlay-ts/ember'
import type { BoardPalette } from '@inlay-ts/ember'
import type { Board } from '@inlay-ts/lattice'

/** A lane of a demo board: its key, its name and the colour of its status dot. */
export interface BoardLane {
  key: string
  label: string
  color: string
}

const GRAY = '#8b8b96'
const BLUE = '#2563eb'
const GREEN = '#059669'

/** The lanes of the board demo. */
export const LANES: BoardLane[] = [
  { key: 'todo', label: 'To do', color: GRAY },
  { key: 'doing', label: 'Doing', color: BLUE },
  { key: 'done', label: 'Done', color: GREEN },
]

/** The lanes of the plan that a person presents in the meeting demo. */
export const PLAN_LANES: BoardLane[] = [
  { key: 'next', label: 'Next', color: GRAY },
  { key: 'now', label: 'In progress', color: BLUE },
  { key: 'done', label: 'Done', color: GREEN },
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

/** The tags that the inspector of the Board app can set, in order. */
export const BOARD_TAGS = Object.keys(BOARD_PALETTE.tags)

/** The tag fields of a new card with the tags `names`: one field for each tag (ADR 0013). */
export function tagsOn(...names: string[]): Record<string, true> {
  return Object.fromEntries(names.map(name => [tagField(name), true]))
}

/** The people that the inspector of the Board app can assign, in order. */
export const BOARD_PEOPLE = Object.keys(BOARD_PALETTE.people)

/**
 * Adds a card to the end of a lane, and gives its id. The id is unique for each person, so two
 * people who add a card at the same time each keep their card. The title has the next number.
 */
export function addCard(cards: Board, lane: string): string {
  const id = crypto.randomUUID()
  cards.add({ id, title: `Card ${cards.items().length + 1}`, status: lane })
  return id
}
