// The draft of `<Poll>`: the text that a person writes before the others see it.
import { tracked } from '@glimmer/tracking'
import type { PollOption, PollState } from '@inlay-ts/core'
import { PollCheck, PollForm, PollMachine } from './poll-machine.ts'

/** The empty rows of a new poll. */
const NEW_ROWS = 3

const row = (label = ''): PollOption => ({ id: crypto.randomUUID().slice(0, 8), label })
const hasText = (option: PollOption) => option.label.trim() !== ''

/**
 * The draft of a poll. It is on this device only: the document does not have it before the poll
 * starts. `<Poll>` makes one. A host that takes the component off the page and puts it back, for
 * example behind a tab, makes the draft itself and gives it as `@draft`, so the text stays.
 */
export class PollDraft {
  readonly #machine = new PollMachine()
  /** Changes with each transition of the machine, so a template reads the state again. */
  @tracked private transitions = 0
  /** The count of transitions. A plain field: the listener writes the tracked one, and reads none. */
  #count = 0

  @tracked question = ''
  @tracked options: PollOption[] = []
  @tracked hideResults = true
  /** True: the host tells the others when the poll starts. */
  @tracked announce = true
  /** True: the person agreed that the start of the draft deletes the votes. */
  #deletesVotes = false

  /** `writing` true: the form is open at the start, for a poll that the person just made. */
  constructor({ writing = false }: { writing?: boolean } = {}) {
    this.#machine.start()
    this.#machine.subscribe(() => (this.transitions = ++this.#count))
    if (writing) this.write()
  }

  #is(form: PollForm): boolean {
    void this.transitions
    return this.#machine.matches(form)
  }

  get isWriting(): boolean {
    return this.#is(PollForm.Writing)
  }

  get isAsking(): boolean {
    return this.#is(PollForm.Asking) || this.isInterrupted
  }

  /** The question about the votes shows, and it came from the form. */
  get isInterrupted(): boolean {
    return this.#is(PollForm.Interrupted)
  }

  get isRelabelling(): boolean {
    return this.#is(PollForm.Relabelling)
  }

  get hasProblem(): boolean {
    void this.transitions
    return this.#machine.matches(PollCheck.Problem)
  }

  /** The options that have text, without the white space at the ends. */
  get filled(): PollOption[] {
    return this.options.filter(hasText).map(({ id, label }) => ({ id, label: label.trim() }))
  }

  get canStart(): boolean {
    return this.question.trim() !== '' && this.filled.length >= 2
  }

  /** Opens an empty form. */
  write(): void {
    this.#fill(
      '',
      Array.from({ length: NEW_ROWS }, () => row()),
      true,
    )
    this.#machine.write()
  }

  /** Opens the form with the poll `state`. A poll with votes asks first. */
  edit(state: PollState, votes: number): void {
    // New ids: a late vote for an old option does not count for the new question.
    const options = [...state.options.map(({ label }) => row(label)), row()]
    this.#fill(state.question, options, state.hideResults === true)
    if (votes > 0) this.#machine.askFirst()
    else this.#machine.write()
  }

  /** Opens the form, and the start of the draft then deletes the votes. */
  deleteVotes(): void {
    this.#deletesVotes = true
    this.#machine.write()
  }

  /** Goes from the question about the votes back to the draft. */
  back(): void {
    this.#machine.write()
  }

  /** Opens the labels of the poll `state` only. */
  relabel(state: PollState): void {
    this.#fill(state.question, [...state.options], state.hideResults === true)
    this.#machine.relabel()
  }

  /** True when the draft can replace a poll with `votes` votes. False: the question shows. */
  mayReplace(votes: number): boolean {
    if (votes === 0 || this.#deletesVotes) return true
    this.#machine.askFirst()
    return false
  }

  reject(): void {
    this.#machine.rejected()
  }

  /** Closes the form. */
  done(): void {
    this.#machine.done()
  }

  setQuestion(text: string): void {
    this.question = text
    this.#changed()
  }

  /** Writes the option `id`. While the person writes the poll, the last row is always empty. */
  setOption(id: string, label: string): void {
    this.options = this.options.map(option => (option.id === id ? { id, label } : option))
    if (this.isWriting && this.options.every(hasText)) this.addOption()
    this.#changed()
  }

  addOption(): void {
    this.options = [...this.options, row()]
  }

  /** Removes the option `id`. Two rows stay. */
  removeOption(id: string): void {
    const rest = this.options.filter(option => option.id !== id)
    this.options = rest.length < 2 ? [...rest, row()] : rest
    this.#changed()
  }

  #fill(question: string, options: PollOption[], hideResults: boolean): void {
    this.question = question
    this.options = options
    this.hideResults = hideResults
    this.announce = true
    this.#deletesVotes = false
  }

  #changed(): void {
    if (this.#machine.matches(PollCheck.Problem)) this.#machine.changed()
  }
}
