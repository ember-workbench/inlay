// The undo of a deck. A deck has two histories of one person: the slides (add, move, copy, delete,
// title) and the text of the open slide, which Tiptap keeps. One Undo button takes back the last
// action, so this class keeps the order of the two.

import type { RecordHistoryChange } from '@inlay-ts/core'

/** An undo and a redo that say if they changed something. */
interface Undoable {
  undo(): boolean
  redo(): boolean
}

type Part = 'slides' | 'text'

export class DeckUndo {
  readonly #parts: Record<Part, Undoable>
  #done: Part[] = []
  #undone: Part[] = []
  /** True while this class runs an undo or a redo: a change is then not a new action. */
  #running = false

  constructor(slides: Undoable, text: Undoable) {
    this.#parts = { slides, text }
  }

  /**
   * This person changed the text. The text has its own steps, so changes in a row are one entry
   * here, and `undo` stays on it until the text has no more steps.
   */
  textChanged(): void {
    if (this.#running) return
    this.#undone = []
    if (this.#done.at(-1) !== 'text') this.#done.push('text')
  }

  /** The history of the slides changed, also by an undo that did not come through this class. */
  slidesChanged(change: RecordHistoryChange): void {
    if (this.#running) return
    if (change === 'step') {
      this.#undone = []
      this.#done.push('slides')
    } else if (change === 'undo') this.#take(this.#done, this.#undone)
    else if (change === 'redo') this.#take(this.#undone, this.#done)
  }

  #take(from: Part[], to: Part[]): void {
    const at = from.lastIndexOf('slides')
    if (at !== -1) from.splice(at, 1)
    to.push('slides')
  }

  /** A different slide opened: its editor has no steps yet, so the old steps of the text go. */
  opened(): void {
    this.#done = this.#done.filter(part => part !== 'text')
    this.#undone = this.#undone.filter(part => part !== 'text')
  }

  undo = (): boolean => this.#go('undo', this.#done, this.#undone)
  redo = (): boolean => this.#go('redo', this.#undone, this.#done)

  #go(action: 'undo' | 'redo', from: Part[], to: Part[]): boolean {
    for (let part = from.at(-1); part; part = from.at(-1)) {
      const done = this.#run(part, action)
      if (!done || part === 'slides') from.pop()
      if (!done) continue
      if (part === 'slides' || to.at(-1) !== 'text') to.push(part)
      return true
    }
    return false
  }

  #run(part: Part, action: 'undo' | 'redo'): boolean {
    this.#running = true
    try {
      return this.#parts[part][action]()
    } finally {
      this.#running = false
    }
  }
}
