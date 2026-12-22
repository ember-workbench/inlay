// The data of `<Inlay::BoardCard>`: the fields of a card record, as the card shows them.
import { FALLBACK_COLOR } from '@inlay-ts/core'
import type { JsonObject } from '@inlay-ts/core'

/** A tag chip of a card: its name and the colour of its dot (a hex colour). */
export interface BoardCardTag {
  name: string
  color: string
}

/** A person on a card: the assignee. The colour is a hex colour. */
export interface BoardCardPerson {
  name: string
  color: string
}

/** The colours of the tags and of the people of a board, by name. */
export interface BoardPalette {
  tags?: Readonly<Record<string, string>>
  people?: Readonly<Record<string, string>>
}

/** What `<Inlay::BoardCard>` shows of a card record. */
export interface BoardCardView {
  title: string
  tags: BoardCardTag[]
  assignee: BoardCardPerson | undefined
  /** The due date as text, for example `Jan 8`. */
  due: string | undefined
}

const HEX = /^#[0-9a-f]{6}$/iu
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/u
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** A colour that is safe in a style: `value` when it is a hex colour, else the fallback gray. */
export function safeColor(value: unknown): string {
  return typeof value === 'string' && HEX.test(value) ? value : FALLBACK_COLOR
}

/** The first letter of the first two words of a name, in upper case. */
export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/u)
    .slice(0, 2)
    .map(word => word.charAt(0).toUpperCase())
    .join('')
}

/** `2027-01-08` as `Jan 8`, or undefined when the text is not a calendar date. */
export function dueText(value: unknown): string | undefined {
  const match = typeof value === 'string' ? DATE.exec(value) : null
  if (!match) return undefined
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined
  return `${MONTHS[month - 1]} ${day}`
}

/**
 * The view of a card record. The record has `title` (text), `tags` (a list of tag names),
 * `assignee` (the name of a person) and `due` (a date as `YYYY-MM-DD`). Each field but the title
 * is optional. A name that is not in the palette gets the fallback colour.
 */
export function boardCardOf(card: JsonObject, palette: BoardPalette = {}): BoardCardView {
  const tags = Array.isArray(card['tags']) ? card['tags'] : []
  const assignee = card['assignee']
  return {
    title: typeof card['title'] === 'string' ? card['title'] : '',
    tags: tags
      .filter((tag): tag is string => typeof tag === 'string' && tag !== '')
      .map(name => ({ name, color: safeColor(palette.tags?.[name]) })),
    assignee:
      typeof assignee === 'string' && assignee !== ''
        ? { name: assignee, color: safeColor(palette.people?.[assignee]) }
        : undefined,
    due: dueText(card['due']),
  }
}
