// The questions of a form (ADR 0018). A question is a record in the map `records:questions`, and
// each option of a choice is a record inside its question, so two people who add two options keep
// the two. The answers stay in the map `answers`, one key for each question, as before the
// questions. The title is in the map `form`.
import { records } from './records'
import type { JsonValue, RecordMap } from './map'
import type { DocRecord, Place, Records } from './records'
import type { KindHandle } from './kinds'

/** The map of the questions. For an undo, give its `RecordHistory` map to `FormQuestions`. */
export const FORM_QUESTIONS = 'records:questions'
const ANSWERS = 'answers'
const ABOUT = 'form'

/** The types of question. */
export const QUESTION_TYPES = ['short', 'long', 'number', 'choice', 'date'] as const
export type QuestionType = (typeof QUESTION_TYPES)[number]

/** One option of a choice. The answer keeps its id, so a new label keeps the answers. */
export interface QuestionOption {
  id: string
  label: string
}

export interface Question {
  /** The key of the answer in the map `answers`. */
  id: string
  type: QuestionType
  label: string
  required: boolean
  /** The options of a choice, in order. A different type keeps them, but does not show them. */
  options: QuestionOption[]
}

/** An answer: a text, an option id or a date (`YYYY-MM-DD`), or a number. */
export type Answer = string | number

/** The two questions of each form from before the questions. Their ids are the keys of the answers. */
const OLD: readonly Question[] = [
  { id: 'title', type: 'short', label: 'Title', required: false, options: [] },
  { id: 'place', type: 'short', label: 'Place', required: false, options: [] },
]

const DATE = /^\d{4}-\d{2}-\d{2}$/u

const textOf = (value: JsonValue | undefined): string => (typeof value === 'string' ? value : '')

const isType = (value: JsonValue | undefined): value is QuestionType =>
  QUESTION_TYPES.some(type => type === value)

/** The value when it is an answer of the type of the question, else undefined. */
function answerFor(question: Question, value: JsonValue | undefined): Answer | undefined {
  if (question.type === 'number')
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined
  if (typeof value !== 'string' || value.trim() === '') return undefined
  if (question.type === 'choice')
    return question.options.some(option => option.id === value) ? value : undefined
  if (question.type === 'date') return DATE.test(value) ? value : undefined
  return value
}

/** The questions and the answers of a form document. */
export class FormQuestions {
  readonly #records: Records
  /** The same questions with no undo: the two questions of an old form are not a step of a person. */
  readonly #plain: Records
  readonly #answers: RecordMap
  readonly #about: RecordMap

  /** `questions` is the map to write the questions to, for example the map of a `RecordHistory`. */
  constructor(handle: KindHandle, questions: RecordMap = handle.map(FORM_QUESTIONS)) {
    this.#records = records(questions)
    this.#plain = records(handle.map(FORM_QUESTIONS))
    this.#answers = handle.map(ANSWERS)
    this.#about = handle.map(ABOUT)
  }

  /** The title of the form. A form from before the questions has none. */
  get title(): string {
    return textOf(this.#about.get('title'))
  }

  set title(title: string) {
    this.#about.set('title', title)
  }

  /** The questions, in order. A record that is not a question is not in the list. */
  list(): Question[] {
    const tree = this.#records.tree()
    const known = (tree.get(null) ?? []).flatMap(record => {
      if (!isType(record['type'])) return []
      const options = (tree.get(record.id) ?? []).map(option => ({
        id: option.id,
        label: textOf(option['label']),
      }))
      return [this.#read(record, record['type'], options)]
    })
    return known.length > 0 || !this.#isOld() ? known : [...OLD]
  }

  #read(record: DocRecord, type: QuestionType, options: QuestionOption[]): Question {
    return {
      id: record.id,
      type,
      label: textOf(record['label']),
      required: record['required'] === true,
      options,
    }
  }

  /**
   * True for a form from before the questions: it has an answer to one of its two questions, and no
   * person wrote a question. A person who deletes each question leaves the mark `questions`.
   */
  #isOld(): boolean {
    return (
      this.#about.get('questions') !== true &&
      OLD.some(({ id }) => this.#answers.get(id) !== undefined)
    )
  }

  /**
   * Writes the two questions of an old form before the first change of the questions. The ids are
   * the same for each person, so two people who do it at the same time write the same records.
   */
  #keepOld(): void {
    if (this.#about.get('questions') === true) return
    if (this.#isOld())
      for (const { id, type, label } of OLD)
        if (!this.#plain.get(id)) this.#plain.put({ id, type, label, required: false })
    this.#about.set('questions', true)
  }

  /** Adds a question at the end, and gives its id. */
  add(label = '', type: QuestionType = 'short'): string {
    this.#keepOld()
    const id = crypto.randomUUID()
    this.#records.put({ id, type, label, required: false })
    return id
  }

  /** Puts a copy of the question after it, with its options and with no answer. Gives its id. */
  duplicate(id: string): string {
    this.#keepOld()
    const question = this.#require(id)
    const copy = crypto.randomUUID()
    const { type, label, required } = question
    this.#records.put({ id: copy, type, label, required }, { after: id })
    for (const option of question.options)
      this.#records.put({ id: crypto.randomUUID(), label: option.label }, { parent: copy })
    return copy
  }

  /** Moves a question to `place`. */
  move(id: string, place: Pick<Place, 'before' | 'after'>): void {
    this.#keepOld()
    this.#records.move(id, place)
  }

  /**
   * Deletes a question with its options. The answer stays in the document, so an undo gives the
   * question back with its answer.
   */
  remove(id: string): void {
    this.#keepOld()
    const { options } = this.#require(id)
    this.#records.remove(id)
    for (const option of options) this.#records.remove(option.id)
  }

  setLabel(id: string, label: string): void {
    this.#keepOld()
    this.#records.setField(id, 'label', label)
  }

  setRequired(id: string, required: boolean): void {
    this.#keepOld()
    this.#records.setField(id, 'required', required)
  }

  /** Changes the type. A new choice gets two options. An answer of a different type does not show. */
  setType(id: string, type: QuestionType): void {
    this.#keepOld()
    const { options } = this.#require(id)
    this.#records.setField(id, 'type', type)
    if (type !== 'choice' || options.length > 0) return
    this.addOption(id, 'Option 1')
    this.addOption(id, 'Option 2')
  }

  /** Adds an option to a choice, and gives its id. */
  addOption(id: string, label: string): string {
    const option = crypto.randomUUID()
    this.#records.put({ id: option, label }, { parent: id })
    return option
  }

  setOption(option: string, label: string): void {
    this.#records.setField(option, 'label', label)
  }

  removeOption(option: string): void {
    this.#records.remove(option)
  }

  /** The answer of a question, or undefined when it has none of its type. */
  answer(question: Question): Answer | undefined {
    return answerFor(question, this.#answers.get(question.id))
  }

  /** Writes an answer. `undefined` and an empty text remove it. */
  setAnswer(id: string, answer: Answer | undefined): void {
    if (answer === undefined || answer === '') this.#answers.delete(id)
    else this.#answers.set(id, answer)
  }

  /** How many questions have an answer. */
  get progress(): { answered: number; total: number } {
    const questions = this.list()
    const answered = questions.filter(question => this.answer(question) !== undefined)
    return { answered: answered.length, total: questions.length }
  }

  /** Calls `listener` when a question, an answer or the title changes, here or by a peer. */
  onChange(listener: () => void): () => void {
    const stops = [
      this.#records.onChange(() => listener()),
      this.#answers.onChange(() => listener()),
      this.#about.onChange(() => listener()),
    ]
    return () => stops.forEach(stop => stop())
  }

  #require(id: string): Question {
    const question = this.list().find(one => one.id === id)
    if (!question) throw new Error(`There is no question with the id "${id}".`)
    return question
  }
}
