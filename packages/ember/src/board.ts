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

/** The parts of the work of a card: how many there are, and how many are done. */
export interface BoardCardProgress {
  done: number
  total: number
}

/** The colour of the status of a card. */
export type BoardCardTone = 'neutral' | 'good' | 'attention'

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

/** The parts of a progress bar, the done ones first, or null when there is no part. */
export function progressParts(
  progress: BoardCardProgress | undefined,
): (BoardCardProgress & { each: boolean[] }) | null {
  const total = Math.max(0, Math.floor(progress?.total ?? 0))
  // `NaN` and 0 give no bar. shortcut: one element for each part, a plain bar for 100 parts or more.
  if (!(total > 0)) return null
  const done = Math.min(total, Math.max(0, Math.floor(progress?.done ?? 0)))
  return { done, total, each: Array.from({ length: total }, (_, part) => part < done) }
}

/** The first letter of the first two words of a name, in upper case. */
export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/u)
    .slice(0, 2)
    .map(word => (Array.from(word)[0] ?? '').toUpperCase())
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

/** The start of the name of a tag field: the field `tag:Docs` is true when the card has `Docs`. */
const TAG = 'tag:'

/**
 * The field of a card for the tag `name` (ADR 0013): `true` adds the tag, `false` removes it.
 * Each tag has its own field, so two people who change two different tags of one card at the
 * same time keep the two changes. Write it with `Board.setField(id, tagField(name), on)`.
 */
export function tagField(name: string): string {
  return TAG + name
}

/** The tags list of an old card (0.8 and earlier): the names in its `tags` field. */
function oldTags(card: JsonObject): string[] {
  const tags = card['tags']
  return Array.isArray(tags)
    ? tags.filter((tag): tag is string => typeof tag === 'string' && tag !== '')
    : []
}

/**
 * The tags of a card. A tag field that is `true` adds the tag, and `false` removes it. A card
 * from before the tag fields (0.8 and earlier) has a `tags` list: each tag of the list that has
 * no tag field stays. A change of a tag does not copy the list into tag fields: a copy would also
 * write the fields of the other tags, and a parallel change of one of those tags by a different
 * person could then be lost. The tags of `order` come first, in that order, then the other tags.
 */
export function cardTags(card: JsonObject, order: ReadonlyArray<string> = []): string[] {
  const on = new Map<string, boolean>()
  for (const [field, value] of Object.entries(card)) {
    if (field.startsWith(TAG) && field.length > TAG.length && typeof value === 'boolean')
      on.set(field.slice(TAG.length), value)
  }
  const tags = new Set<string>()
  for (const name of oldTags(card)) if (on.get(name) !== false) tags.add(name)
  for (const [name, value] of on) if (value) tags.add(name)
  return [...order.filter(name => tags.has(name)), ...[...tags].filter(n => !order.includes(n))]
}

/**
 * The view of a card record. The record has `title` (text), a field `tag:<name>` for each tag
 * (`true` or `false`, see `cardTags`), `assignee` (the name of a person) and `due` (a date as
 * `YYYY-MM-DD`). Each field but the title is optional. The tags of the palette come first, in the
 * order of the palette. A name that is not in the palette gets the fallback colour.
 */
export function boardCardOf(card: JsonObject, palette: BoardPalette = {}): BoardCardView {
  const assignee = card['assignee']
  return {
    title: typeof card['title'] === 'string' ? card['title'] : '',
    tags: cardTags(card, Object.keys(palette.tags ?? {})).map(name => ({
      name,
      color: safeColor(palette.tags?.[name]),
    })),
    assignee:
      typeof assignee === 'string' && assignee !== ''
        ? { name: assignee, color: safeColor(palette.people?.[assignee]) }
        : undefined,
    due: dueText(card['due']),
  }
}
