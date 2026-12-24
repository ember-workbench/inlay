// Records: JSON objects by id in one shared map, with a rank for the order and a parent for trees
// (ADR 0001). The model uses only `RecordMap`, so it works on each Dovetail engine.
import {
  applyFields,
  changedIds,
  fieldKey,
  fieldKeyParts,
  withFields,
  writeField,
  writtenFields,
} from './fields'
import { compareRanks, isRank, rankBetween } from './rank'
import type { JsonObject, JsonValue, RecordMap } from './map'

/** One record. `parent` is the id of the record that contains it, or null for the root. */
export interface DocRecord extends JsonObject {
  id: string
  rank: string
  parent: string | null
}

/** The fields of a new record. `rank` and `parent` come from the place. */
export type NewRecord = { id: string } & { [field: string]: JsonValue }

/**
 * Where a record goes: under `parent` (the root when absent), after the record `after` or before
 * the record `before`. With neither, the record goes to the end of the parent.
 */
export interface Place {
  parent?: string | null
  after?: string
  before?: string
}

/** The fields of a record with no field key. */
const NO_FIELDS: ReadonlySet<string> = new Set()

/** The fields that only `put` and `move` write. */
const PLACE_FIELDS = new Set(['id', 'rank', 'parent'])

function isRecord(key: string, value: JsonValue | undefined): value is DocRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  return (
    value.id === key &&
    isRank(value.rank) &&
    (value.parent === null || typeof value.parent === 'string')
  )
}

function byRank(a: DocRecord, b: DocRecord): number {
  return compareRanks(a.rank, b.rank) || compareRanks(a.id, b.id)
}

/**
 * A rank for the place `index` of `siblings`. Two peers can give two records the same rank. There
 * is no rank between equal ranks, so the place is after all records with the rank before it.
 */
function rankAt(siblings: DocRecord[], index: number): string {
  const before = siblings[index - 1]?.rank
  let next = index
  while (before !== undefined && next < siblings.length && siblings[next]!.rank <= before) next++
  return rankBetween(before, siblings[next]?.rank)
}

/**
 * Puts one record of each parent loop under the root. Each record has one parent, so each loop is
 * a cycle of a functional graph. Break each cycle at its smallest id. The cycles do not share
 * records, so the order of the walk does not change the result.
 */
function breakLoops(parents: Map<string, string | null>): void {
  const done = new Set<string>()
  for (const start of parents.keys()) {
    const path = new Set<string>()
    let id: string | null = start
    while (id !== null && !done.has(id)) {
      path.add(id)
      done.add(id)
      id = parents.get(id) ?? null
    }
    // The walk came back to its own path: the records from `id` to the end of it are a loop.
    if (id === null || !path.has(id)) continue
    const walked = [...path]
    const loop = walked.slice(walked.indexOf(id))
    parents.set(loop.sort(compareRanks)[0]!, null)
  }
}

/** The records in the map of a document. */
export class Records {
  /**
   * The fields that have a field key, by record id (ADR 0013). The first `onChange` listener
   * builds it from all the entries of the map, and the listeners keep it, so `get` reads only the
   * keys of its record. `undefined` while no listener is on.
   */
  #fields: Map<string, Set<string>> | undefined
  #listeners = 0

  constructor(readonly map: RecordMap) {}

  /**
   * The record `id` with its field writes, or undefined. A map value that is not a record is
   * ignored.
   */
  get(id: string): DocRecord | undefined {
    const value = this.map.get(id)
    const fields = this.written(id)
    const merged =
      fields.size === 0
        ? value
        : applyFields(
            value,
            [...fields].map(field => [field, this.map.get(fieldKey(id, field))]),
          )
    return isRecord(id, merged) ? merged : undefined
  }

  /** All records with their field writes, in no fixed order. */
  all(): DocRecord[] {
    return withFields(this.map.entries()).flatMap(([key, value]) =>
      isRecord(key, value) ? [value] : [],
    )
  }

  /**
   * The parent that a client shows for `id`. A record with a deleted parent shows under the
   * root. In a parent loop, the record with the smallest id shows under the root.
   */
  parentOf(id: string): string | null {
    return this.parents().get(id) ?? null
  }

  /** The records that show under `parent` (null: the root), by rank, then by id. */
  children(parent: string | null): DocRecord[] {
    return this.tree().get(parent) ?? []
  }

  /**
   * The children of each parent that shows (null: the root), by rank, then by id, in one read of
   * the map. A view of the whole tree reads this one time, not `children` for each record.
   */
  tree(): Map<string | null, DocRecord[]> {
    const records = this.all()
    const parents = this.parents(records)
    const tree = new Map<string | null, DocRecord[]>()
    for (const record of records) {
      const parent = parents.get(record.id) ?? null
      const siblings = tree.get(parent)
      if (siblings) siblings.push(record)
      else tree.set(parent, [record])
    }
    for (const siblings of tree.values()) siblings.sort(byRank)
    return tree
  }

  /** Adds a record at `place`. Throws when the id exists. */
  put(record: NewRecord, place: Place = {}, origin?: unknown): DocRecord {
    if (this.get(record.id)) throw new Error(`A record with the id "${record.id}" exists.`)
    // A peer can write a field of a record that this peer removed. The new record does not get it.
    this.deleteFields(record.id, origin)
    const value: DocRecord = { ...record, ...this.at(place, record.id) }
    this.map.set(record.id, value, origin)
    return value
  }

  /**
   * Changes fields of the record `id` in the value of the record: a parallel write of a different
   * field or a parallel move of the record can remove the change. `setField` keeps it. A field
   * that has a field write changes with a field write. The id, rank and parent do not change.
   */
  patch(id: string, fields: JsonObject, origin?: unknown): DocRecord {
    const current = this.require(id)
    const written = new Set(this.written(id))
    const own: JsonObject = {}
    for (const [field, value] of Object.entries(fields)) {
      if (PLACE_FIELDS.has(field)) continue
      if (written.has(field)) this.writeField(id, field, value, origin)
      else own[field] = value
    }
    if (Object.keys(own).length > 0) this.map.set(id, { ...this.base(id), ...own }, origin)
    return { ...current, ...fields, id, rank: current.rank, parent: current.parent }
  }

  /**
   * Writes one field of the record `id` in its own key of the map (ADR 0013). A parallel write of
   * a different field, of the whole record or a move of the record does not remove it. `undefined`
   * removes the field. The id, rank and parent are not fields: `move` writes them.
   */
  setField(id: string, field: string, value: JsonValue | undefined, origin?: unknown): DocRecord {
    if (PLACE_FIELDS.has(field)) throw new Error(`setField cannot write the field "${field}".`)
    this.require(id)
    this.writeField(id, field, value, origin)
    return this.require(id)
  }

  /** Moves the record `id` to `place`. Only the rank and the parent change. */
  move(id: string, place: Place, origin?: unknown): DocRecord {
    this.require(id)
    const value = { ...this.base(id), ...this.at(place, id) }
    this.map.set(id, value, origin)
    return this.require(id)
  }

  /** Removes the record `id`. Its children show under the root until a person moves them. */
  remove(id: string, origin?: unknown): void {
    this.require(id)
    this.map.delete(id, origin)
    this.deleteFields(id, origin)
  }

  /**
   * Calls `listener` with the changed ids, for local and merged changes. While a listener is on,
   * an index of the field keys makes each read of a record fast. With no listener, a read reads the
   * map, so a short-lived `Records` leaves no listener on the map.
   */
  onChange(listener: (ids: string[], origin: unknown) => void): () => void {
    if (this.#listeners++ === 0) {
      this.#fields = new Map()
      for (const [key] of this.map.entries()) this.noteKey(key)
    }
    const stop = this.map.onChange((keys, origin) => {
      // The listener can read the changed records: the index has the changed keys first.
      this.noteKeys(keys)
      listener(changedIds(keys), origin)
    })
    let stopped = false
    return () => {
      if (stopped) return
      stopped = true
      stop()
      if (--this.#listeners === 0) this.#fields = undefined
    }
  }

  /** The fields of the record `id` that have a field key in the map. */
  private written(id: string): ReadonlySet<string> {
    if (!this.#fields) return writtenFields(this.map, id)
    return this.#fields.get(id) ?? NO_FIELDS
  }

  /** Puts each changed key in the index of field keys, or takes it out. */
  private noteKeys(keys: string[]): void {
    if (this.#fields) for (const key of keys) this.noteKey(key)
  }

  private noteKey(key: string): void {
    const parts = fieldKeyParts(key)
    if (!parts || !this.#fields) return
    const [id, field] = parts
    const fields = this.#fields.get(id)
    if (this.map.get(key) !== undefined) {
      if (fields) fields.add(field)
      else this.#fields.set(id, new Set([field]))
    } else if (fields) {
      fields.delete(field)
      if (fields.size === 0) this.#fields.delete(id)
    }
  }

  /** Writes one field key. The index has it at once, also when `onChange` comes later. */
  private writeField(
    id: string,
    field: string,
    value: JsonValue | undefined,
    origin: unknown,
  ): void {
    writeField(this.map, id, field, value, origin)
    this.noteKeys([fieldKey(id, field)])
  }

  /** Deletes each field key of the record `id`. */
  private deleteFields(id: string, origin: unknown): void {
    for (const field of [...this.written(id)]) {
      this.map.delete(fieldKey(id, field), origin)
      this.noteKeys([fieldKey(id, field)])
    }
  }

  /** The value of the record `id` in the map, with no field writes. */
  private base(id: string): DocRecord {
    const value = this.map.get(id)
    if (!isRecord(id, value)) throw new Error(`There is no record with the id "${id}".`)
    return value
  }

  private require(id: string): DocRecord {
    const record = this.get(id)
    if (!record) throw new Error(`There is no record with the id "${id}".`)
    return record
  }

  /** The rank and parent of a place, for the record `self`. */
  private at(place: Place, self: string): { rank: string; parent: string | null } {
    const anchorId = place.after ?? place.before
    const anchor = anchorId === undefined ? undefined : this.require(anchorId)
    const parent = anchor ? this.parentOf(anchor.id) : (place.parent ?? null)
    const shown = this.children(parent)
    const siblings = shown.filter(record => record.id !== self)
    let index = siblings.length
    if (anchor) {
      // A record that moves before or after itself keeps its place.
      const list = anchor.id === self ? shown : siblings
      index = list.findIndex(record => record.id === anchor.id)
      if (place.after && anchor.id !== self) index++
    }
    return { rank: rankAt(siblings, index), parent }
  }

  /** The parent that a client shows for each record (the read rule of ADR 0001). */
  private parents(records: DocRecord[] = this.all()): Map<string, string | null> {
    const live = new Set(records.map(record => record.id))
    const parents = new Map<string, string | null>()
    for (const { id, parent } of records) {
      parents.set(id, parent !== null && live.has(parent) ? parent : null)
    }
    breakLoops(parents)
    return parents
  }
}

/** The records in `map`, for example `records(handle.map('records:outline'))`. */
export function records(map: RecordMap): Records {
  return new Records(map)
}
