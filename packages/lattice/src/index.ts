// @inlay-ts/lattice: a Lattice board on a map of cards with a string rank (FR-5, ADR 0001). The
// binding types the board structurally, so it has no Lattice import.
import {
  changedIds,
  deleteFields,
  getWithFields,
  isRank,
  rankBetween,
  withFields,
  writeField,
  writtenFields,
} from '@inlay-ts/core'
import type { JsonObject, JsonValue, RecordMap } from '@inlay-ts/core'

/** The rank of a card. A number rank is from a board before Inlay (Dovetail ADR 0031). */
export type BoardRank = number | string

/** A card: a JSON object with an `id` and a `rank`, in one value of the map. The key is the id. */
export interface Card extends JsonObject {
  id: string
  rank: BoardRank
}

/** Number ranks sort first, by value. Then string ranks sort as strings. */
export function compareBoardRanks(a: BoardRank, b: BoardRank): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  if (typeof a === 'number') return -1
  if (typeof b === 'number') return 1
  return a < b ? -1 : a > b ? 1 : 0
}

const byRank = (a: Card, b: Card) =>
  compareBoardRanks(a.rank, b.rank) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

function isCard(key: string, value: JsonValue | undefined): value is Card {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const rank = value['rank']
  return (
    value['id'] === key && ((typeof rank === 'number' && Number.isFinite(rank)) || isRank(rank))
  )
}

export interface BoardOptions {
  /** The field of a card that is its lane key, for example `status`. */
  lane: string
  /** The origin of each write, for example the undo scope of the person. */
  origin?: unknown
}

export interface Board {
  /** All the cards, by rank, then by id: the `@items` of a `LatticeBoard`. */
  items(): Card[]
  /** Adds a card at the end of its lane. Throws when the id exists. */
  add(card: { id: string } & JsonObject): Card
  /**
   * The `@onMove` of a `LatticeBoard`: it writes the lane and a string rank of the card. A drop
   * before a card with a number rank goes to the first place after the number ranks of the lane,
   * because no string rank sorts before a number rank.
   */
  move(item: { id: string }, toLane: JsonValue, toIndex: number, fromLane: JsonValue): Promise<void>
  /**
   * Writes one field of the card `id` in its own key of the map (ADR 0013), for example its
   * title. A parallel move of the card or a parallel write of a different field does not remove
   * it. `undefined` removes the field. The id and the rank are not fields: `move` writes them.
   */
  setField(id: string, field: string, value: JsonValue | undefined): Card
  /**
   * Removes the card `id` and its field writes. Throws when there is no such card. For an undo,
   * give the map of a `RecordHistory` to the board, and call this in its `step`.
   */
  remove(id: string): void
  /** Calls `listener` with the changed ids, for local and merged changes. */
  onChange(listener: (ids: string[], origin: unknown) => void): () => void
}

/** A Lattice board on the cards of `map`. */
export function board(map: RecordMap, options: BoardOptions): Board {
  const { lane, origin } = options
  const items = () =>
    withFields(map.entries())
      .flatMap(([key, value]) => (isCard(key, value) ? [value] : []))
      .sort(byRank)

  /** A string rank for the place `index` of the cards of `toLane`, without the card `self`. */
  const rankAt = (toLane: JsonValue, index: number, self: string): string => {
    const cards = items().filter(card => card[lane] === toLane && card.id !== self)
    const strings = cards.filter(card => typeof card.rank === 'string')
    const at = Math.min(strings.length, Math.max(0, index - (cards.length - strings.length)))
    const before = strings[at - 1]?.rank as string | undefined
    // Two peers can give two cards the same rank, and there is no rank between equal ranks.
    let next = at
    while (before !== undefined && next < strings.length && strings[next]!.rank <= before) next++
    return rankBetween(before, strings[next]?.rank as string | undefined)
  }

  /** The value of the card `id` in the map, with no field writes. */
  const stored = (id: string): Card => {
    const current = map.get(id)
    if (!isCard(id, current)) throw new Error(`There is no card with the id "${id}".`)
    return current
  }

  return {
    items,
    add(card) {
      if (isCard(card.id, map.get(card.id)))
        throw new Error(`A card with the id "${card.id}" exists.`)
      // A peer can write a field of a card that this peer removed. The new card does not get it.
      deleteFields(map, card.id, origin)
      const value: Card = { ...card, rank: rankAt(card[lane] ?? null, Infinity, card.id) }
      map.set(card.id, value, origin)
      return value
    },
    async move(item, toLane, toIndex) {
      const current = stored(item.id)
      const rank = rankAt(toLane, toIndex, item.id)
      // The value of the card gets only the new rank (and the lane), so a parallel field write
      // stays. A lane that has a field write changes with a field write.
      if (writtenFields(map, item.id).has(lane)) {
        writeField(map, item.id, lane, toLane, origin)
        map.set(item.id, { ...current, rank }, origin)
      } else map.set(item.id, { ...current, [lane]: toLane, rank }, origin)
    },
    setField(id, field, value) {
      if (field === 'id' || field === 'rank')
        throw new Error(`setField cannot write the field "${field}".`)
      stored(id)
      writeField(map, id, field, value, origin)
      const card = getWithFields(map, id)
      if (!isCard(id, card)) throw new Error(`There is no card with the id "${id}".`)
      return card
    },
    remove(id) {
      stored(id)
      map.delete(id, origin)
      deleteFields(map, id, origin)
    },
    onChange: listener => map.onChange((keys, from) => listener(changedIds(keys), from)),
  }
}
