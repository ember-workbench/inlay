// The undo and redo of one person on the records of a document. The history keeps each write of
// this person, with the value before it. An undo writes the old value back only where the value of
// this person is still there, so it never takes back the change of a different person.
//
// It does not use the undo of the engine: Loro has no undo for shared maps, and the undo of Yjs
// joins all the writes of a short time in one step, also when they are two actions.
import type { JsonValue, RecordMap } from './map'

export interface RecordHistoryOptions {
  /** The origin of the writes that give no origin, and of each undo and redo. */
  origin?: unknown
  /** The number of steps that the history keeps. The default is 100. */
  limit?: number
  /** The time in ms. The default is `Date.now`. */
  now?: () => number
}

/**
 * What happened to the history: a new step, one more write in the last step (a person types), an
 * undo or a redo.
 */
export type RecordHistoryChange = 'step' | 'write' | 'undo' | 'redo'

/** One key that a step changed. `undefined` is a key that is not there. */
interface Change {
  key: string
  before: JsonValue | undefined
  after: JsonValue | undefined
}

interface Step {
  changes: Change[]
  /** The time of the last write of a step that a write of the same key can join, or null. */
  open: number | null
}

/** Writes of one key in this time (ms) are one step, as when a person types a title. */
const TYPING_MS = 1000

/** True when two values have the same content. The order of the keys of an object does not matter. */
function same(a: JsonValue | undefined, b: JsonValue | undefined): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) || Array.isArray(b))
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, index) => same(item, b[index]))
    )
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length && keys.every(key => key in b && same(a[key], b[key]))
  )
}

/**
 * The undo and redo of the writes of one person. Give `history.map` to the records or to the board
 * of the document, and put each action that writes more than one key in `history.step`.
 */
export class RecordHistory {
  /** The map of the document. The history keeps each write that goes through it. */
  readonly map: RecordMap
  readonly #target: RecordMap
  readonly #origin: unknown
  readonly #limit: number
  readonly #now: () => number
  readonly #listeners = new Set<(change: RecordHistoryChange) => void>()
  #undo: Step[] = []
  #redo: Step[] = []
  /** The step of the `step` that runs now. */
  #running: Step | null = null

  constructor(target: RecordMap, options: RecordHistoryOptions = {}) {
    this.#target = target
    this.#origin = options.origin
    this.#limit = options.limit ?? 100
    this.#now = options.now ?? Date.now
    this.map = {
      get: key => target.get(key),
      entries: () => target.entries(),
      onChange: listener => target.onChange(listener),
      set: (key, value, origin) => this.#write(key, value, origin),
      delete: (key, origin) => this.#write(key, undefined, origin),
    }
  }

  /** True when an undo changes the document. */
  get canUndo(): boolean {
    return this.#undo.some(step => this.#works(step))
  }

  /** True when a redo changes the document. */
  get canRedo(): boolean {
    return this.#redo.some(step => this.#works(step))
  }

  /** Runs one action of the person: one undo takes back all its writes. */
  step<T>(run: () => T): T {
    if (this.#running) return run()
    const step: Step = { changes: [], open: null }
    this.#running = step
    try {
      return run()
    } finally {
      this.#running = null
      if (step.changes.length > 0) this.#push(step)
    }
  }

  /**
   * Runs writes that belong to the last step, so one undo takes back the two: for example the first
   * text of a new item. With no last step, or after an undo, it is a step of its own.
   */
  more<T>(run: () => T): T {
    const last = this.#undo.at(-1)
    if (this.#running || !last || this.#redo.length > 0) return this.step(run)
    last.open = null
    this.#running = last
    try {
      return run()
    } finally {
      this.#running = null
      this.#tell('write')
    }
  }

  /** Takes back the last step that still changes something. False when there is none. */
  undo(): boolean {
    return this.#go(this.#undo, this.#redo, 'undo')
  }

  /** Does the last step of `undo` again. False when there is none. */
  redo(): boolean {
    return this.#go(this.#redo, this.#undo, 'redo')
  }

  /** Calls `listener` after each write, undo and redo. Returns a function that stops it. */
  onChange(listener: (change: RecordHistoryChange) => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  #write(key: string, value: JsonValue | undefined, origin: unknown): void {
    const before = this.#target.get(key)
    this.#put(key, value, origin ?? this.#origin)
    if (same(before, value)) return
    const change = { key, before, after: value }
    if (this.#running) this.#join(this.#running, change)
    else if (this.#typing(key)) this.#type(change)
    else this.#push({ changes: [change], open: this.#now() })
  }

  /** True when the last step is a write of only `key`, a short time ago. */
  #typing(key: string): boolean {
    const last = this.#undo.at(-1)
    if (!last || last.open === null || this.#redo.length > 0) return false
    return last.changes[0]?.key === key && this.#now() - last.open < TYPING_MS
  }

  #type(change: Change): void {
    const last = this.#undo.at(-1)!
    this.#join(last, change)
    last.open = this.#now()
    this.#tell('write')
  }

  /** Adds a change to a step. A step has one change for each key: from the first value to the last. */
  #join(step: Step, change: Change): void {
    const known = step.changes.find(({ key }) => key === change.key)
    if (known) known.after = change.after
    else step.changes.push(change)
  }

  #push(step: Step): void {
    this.#undo = [...this.#undo, step].slice(-this.#limit)
    this.#redo = []
    this.#tell('step')
  }

  /** The changes of a step that an undo can take back: no other person wrote the key after it. */
  #live(step: Step): Change[] {
    return step.changes.filter(
      ({ key, before, after }) => !same(before, after) && same(this.#target.get(key), after),
    )
  }

  #works(step: Step): boolean {
    return this.#live(step).length > 0
  }

  #go(from: Step[], to: Step[], change: 'undo' | 'redo'): boolean {
    for (let step = from.pop(); step; step = from.pop()) {
      const live = this.#live(step)
      if (live.length === 0) continue
      for (const { key, before } of [...live].reverse()) this.#put(key, before, this.#origin)
      to.push({
        changes: live.map(({ key, before, after }) => ({ key, before: after, after: before })),
        open: null,
      })
      this.#tell(change)
      return true
    }
    return false
  }

  #put(key: string, value: JsonValue | undefined, origin: unknown): void {
    if (value === undefined) this.#target.delete(key, origin)
    else this.#target.set(key, value, origin)
  }

  #tell(change: RecordHistoryChange): void {
    for (const listener of [...this.#listeners]) listener(change)
  }
}
