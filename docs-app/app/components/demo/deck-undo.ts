// The undo of a deck. A deck has two histories of one person: the slides (add, move, copy, delete,
// title) and the text of the open slide, which Tiptap keeps. One Undo button takes back the last
// action, so this class keeps the order of the two.

import type { RecordHistoryChange } from '@inlay-ts/core'

/** An undo and a redo that say if they changed something. */
interface Undoable {
  undo(): boolean
  redo(): boolean
}

/** The history of the text. `depth` is the number of steps that an undo can take back now. */
interface TextHistory extends Undoable {
  readonly depth: number
}

/**
 * One entry of the order: one action on the slides, or the steps of the text between two actions
 * on the slides. An entry of the text keeps the depth at its start (to undo) or the number of its
 * steps (to redo).
 */
type Entry = { part: 'slides' } | { part: 'text'; count: number }

export class DeckUndo {
  readonly #slides: Undoable
  readonly #text: TextHistory
  /** `count` of the text is here the depth of the text before the entry. */
  #done: Entry[] = []
  /** `count` of the text is here the number of steps to do again. */
  #undone: Entry[] = []
  /** The depth of the text at the last action on the slides. */
  #floor = 0
  /** True while this class runs an undo or a redo: a change is then not a new action. */
  #running = false

  constructor(slides: Undoable, text: TextHistory) {
    this.#slides = slides
    this.#text = text
  }

  /** This person changed the text. The changes in a row are one entry here. */
  textChanged(): void {
    if (this.#running) return
    this.#undone = []
    if (this.#done.at(-1)?.part !== 'text') this.#done.push({ part: 'text', count: this.#floor })
  }

  /** The history of the slides changed, also by an undo that did not come through this class. */
  slidesChanged(change: RecordHistoryChange): void {
    if (this.#running) return
    if (change === 'step') {
      this.#undone = []
      this.#floor = this.#text.depth
      this.#done.push({ part: 'slides' })
    } else if (change === 'undo') this.#take(this.#done, this.#undone)
    else if (change === 'redo') this.#take(this.#undone, this.#done)
  }

  #take(from: Entry[], to: Entry[]): void {
    const at = from.map(({ part }) => part).lastIndexOf('slides')
    if (at !== -1) from.splice(at, 1)
    to.push({ part: 'slides' })
  }

  /** A different slide opened: its editor has no steps yet, so the old steps of the text go. */
  opened(): void {
    this.#floor = 0
    this.#done = this.#done.filter(({ part }) => part !== 'text')
    this.#undone = this.#undone.filter(({ part }) => part !== 'text')
  }

  undo = (): boolean => {
    for (let entry = this.#done.at(-1); entry; entry = this.#done.at(-1)) {
      if (entry.part === 'text' && this.#text.depth > entry.count) {
        if (this.#run(this.#text, 'undo')) return this.#undoneText()
      }
      this.#done.pop()
      if (entry.part === 'slides' && this.#run(this.#slides, 'undo')) {
        this.#undone.push(entry)
        return true
      }
    }
    return false
  }

  redo = (): boolean => {
    for (let entry = this.#undone.at(-1); entry; entry = this.#undone.at(-1)) {
      if (entry.part === 'text' && entry.count > 0) {
        const depth = this.#text.depth
        entry.count--
        if (this.#run(this.#text, 'redo')) {
          if (this.#done.at(-1)?.part !== 'text') this.#done.push({ part: 'text', count: depth })
          return true
        }
      }
      this.#undone.pop()
      if (entry.part === 'slides' && this.#run(this.#slides, 'redo')) {
        this.#floor = this.#text.depth
        this.#done.push(entry)
        return true
      }
    }
    return false
  }

  #undoneText(): true {
    const last = this.#undone.at(-1)
    if (last?.part === 'text') last.count++
    else this.#undone.push({ part: 'text', count: 1 })
    return true
  }

  #run(part: Undoable, action: 'undo' | 'redo'): boolean {
    this.#running = true
    try {
      return part[action]()
    } finally {
      this.#running = false
    }
  }
}
