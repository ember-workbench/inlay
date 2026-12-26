// The Form app: people write the questions, and fill them in together. Each person has a mode of
// their own: "Fill in" or "Edit questions". An answer goes to the document at each key.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { isDestroying, registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { Button, Icon } from '@ember-joinery/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import {
  FORM_QUESTIONS,
  FormQuestions,
  RecordHistory,
  selections,
  setSelection,
} from '@inlay-ts/core'
import type { Answer, PeerUser, Question } from '@inlay-ts/core'
import EmptyState, { pasteOf, pastedLines } from './empty-state.gts'
import { AnswerField } from './form-answer.gts'
import { QuestionEditor } from './form-question.gts'
import type { QuestionActions } from './form-question.gts'
import { FORM, PLUS } from './icons.ts'
import UndoMessage from './undo-message.gts'
import { onUndoKey } from './undo-key.ts'
import './form-app.css'

const pressed = (on: boolean) => (on ? 'true' : 'false')

interface FormPaneSignature {
  Args: {
    handle: DocHandle
    name: string
    /** True: the answers show, and a person cannot change them. The stage of the meet page. */
    readOnly?: boolean
  }
  Element: HTMLElement
}

export class FormPane extends Component<FormPaneSignature> implements QuestionActions {
  readonly history: RecordHistory
  readonly form: FormQuestions
  @tracked questions: Question[]
  /** Changes at each change of the document or of the awareness, so the getters read again. */
  @tracked private changes = 0
  @tracked editing: boolean
  /** The id of the question that this person added last: its label takes the focus. */
  @tracked added: string | null = null
  /** The label of the question that this person deleted last, while its message shows. */
  @tracked deleted: string | null = null

  constructor(owner: Owner, args: FormPaneSignature['Args']) {
    super(owner, args)
    this.history = new RecordHistory(args.handle.map(FORM_QUESTIONS))
    this.form = new FormQuestions(args.handle, this.history.map)
    this.questions = this.form.list()
    // A person who starts a form writes its questions first.
    this.editing = this.questions.length === 0
    const { awareness } = args.handle
    const stops = [
      this.form.onChange(() => {
        this.questions = this.form.list()
        this.changes++
      }),
      awareness.onChange(() => this.changes++),
      () => setSelection(awareness, null),
    ]
    registerDestructor(this, () => stops.forEach(stop => stop()))
  }

  get empty(): boolean {
    return this.questions.length === 0
  }

  get edits(): boolean {
    return this.editing && !this.args.readOnly
  }

  get title(): string {
    void this.changes
    return this.form.title
  }

  get progress(): string {
    void this.changes
    const { answered, total } = this.form.progress
    return `${answered} of ${total} answered.`
  }

  answerOf = (question: Question): Answer | undefined => {
    void this.changes
    return this.form.answer(question)
  }

  /** The first other person who is in the question. */
  personOn = (question: Question): PeerUser | undefined => {
    void this.changes
    return selections(this.args.handle.awareness).find(
      ({ value }) => 'field' in value && value.field === question.id,
    )?.user
  }

  setMode = (editing: boolean) => {
    this.editing = editing
    this.added = null
  }

  answer = (question: Question, answer: Answer | undefined) =>
    this.form.setAnswer(question.id, answer)

  /** The question that has the focus of this person. */
  #here: string | null = null

  enter = (question: Question) => this.#goTo(question.id)
  leave = () => this.#goTo(null)

  /**
   * Tells the others which question this person is in. The browser says that the focus left also
   * when a field with the focus goes away in a render, for example when an other person deletes its
   * question. The presence must not change in a render, so the write waits for the end of it, and
   * the last place wins.
   */
  #goTo(field: string | null): void {
    this.#here = field
    void Promise.resolve().then(() => {
      if (isDestroying(this)) return
      setSelection(this.args.handle.awareness, this.#here === null ? null : { field: this.#here })
    })
  }

  setTitle = (event: Event) => (this.form.title = (event.target as HTMLInputElement).value)

  add = () => {
    this.editing = true
    this.added = this.history.step(() => this.form.add())
  }

  /** In an empty form, a pasted list makes a question of each line. */
  paste = (event: ClipboardEvent) => {
    const text = this.empty && !this.args.readOnly ? pasteOf(event) : null
    if (text === null) return
    event.preventDefault()
    this.editing = true
    this.history.step(() => pastedLines(text).forEach(line => this.form.add(line)))
  }

  setLabel: QuestionActions['setLabel'] = (id, label) => this.form.setLabel(id, label)
  setType: QuestionActions['setType'] = (id, type) =>
    this.history.step(() => this.form.setType(id, type))
  setRequired: QuestionActions['setRequired'] = (id, required) =>
    this.history.step(() => this.form.setRequired(id, required))
  addOption: QuestionActions['addOption'] = (id, label) =>
    this.history.step(() => this.form.addOption(id, label))
  setOption: QuestionActions['setOption'] = (id, label) => this.form.setOption(id, label)
  removeOption: QuestionActions['removeOption'] = id =>
    this.history.step(() => this.form.removeOption(id))

  duplicate: QuestionActions['duplicate'] = id => {
    this.added = this.history.step(() => this.form.duplicate(id))
  }

  move: QuestionActions['move'] = (id, by) => {
    const at = this.questions.findIndex(question => question.id === id)
    const other = this.questions[at + by]
    if (!other) return
    const place = by === -1 ? { before: other.id } : { after: other.id }
    this.history.step(() => this.form.move(id, place))
  }

  remove: QuestionActions['remove'] = id => {
    const question = this.questions.find(one => one.id === id)
    this.history.step(() => this.form.remove(id))
    this.deleted = question?.label || 'The question'
  }

  undo = () => {
    this.history.undo()
    this.endMessage()
  }

  redo = () => this.history.redo()
  endMessage = () => (this.deleted = null)

  keydown = (event: KeyboardEvent) => {
    if (this.edits) onUndoKey(event, this)
  }

  isFirst = (index: number) => index === 0
  isLast = (index: number) => index === this.questions.length - 1
  isAdded = (question: Question) => question.id === this.added
  numberOf = (index: number) => index + 1

  /** Enter in a field sends a form of the browser. This form has nothing to send. */
  stay = (event: Event) => event.preventDefault()

  <template>
    <div
      class='form-app'
      role='group'
      aria-label='Form app of {{@name}}'
      tabindex='-1'
      ...attributes
      {{on 'keydown' this.keydown}}
      {{on 'paste' this.paste}}
    >
      {{#unless @readOnly}}
        <div class='doc-tools' role='toolbar' aria-label='Tools of the form of {{@name}}'>
          <Button
            class='form-app-mode'
            @variant='ghost'
            @size='sm'
            aria-pressed={{if this.editing 'false' 'true'}}
            {{on 'click' (fn this.setMode false)}}
          >Fill in</Button>
          <Button
            class='form-app-mode'
            @variant='ghost'
            @size='sm'
            aria-pressed={{pressed this.editing}}
            {{on 'click' (fn this.setMode true)}}
          >Edit questions</Button>
        </div>
      {{/unless}}
      <div class='form-app-body'>
        {{#if this.empty}}
          <EmptyState
            @icon={{FORM}}
            @title='No questions yet'
            @hint={{if
              @readOnly
              'The first question shows here'
              'Write one, or paste a list to get a question per line'
            }}
            @action='Add a question'
            @onStart={{unless @readOnly this.add}}
          />
        {{else if this.edits}}
          <div
            class='form-app-column'
            role='group'
            aria-label='Questions of {{@name}}'
            data-test-form-questions
          >
            <input
              class='form-app-title form-app-title-field'
              aria-label='Title of the form'
              placeholder='Title of the form'
              autocomplete='off'
              value={{this.title}}
              {{on 'input' this.setTitle}}
            />
            {{#each this.questions key='id' as |question index|}}
              <QuestionEditor
                @question={{question}}
                @number={{this.numberOf index}}
                @first={{this.isFirst index}}
                @last={{this.isLast index}}
                @starts={{this.isAdded question}}
                @person={{this.personOn question}}
                @actions={{this}}
                {{on 'focusin' (fn this.enter question)}}
                {{on 'focusout' this.leave}}
              />
            {{/each}}
            <Button class='form-app-add' @variant='outline' {{on 'click' this.add}}>
              <Icon @icon={{PLUS}} @size={{16}} />
              Add a question
            </Button>
          </div>
        {{else}}
          <form
            class='form-app-column'
            aria-label='Form of {{@name}}'
            novalidate
            {{on 'submit' this.stay}}
          >
            <header>
              {{#if this.title}}
                <h4 class='form-app-title'>{{this.title}}</h4>
              {{/if}}
              <p class='form-app-status' data-test-form-status>
                {{#unless @readOnly}}
                  Everyone fills in one form together. Answers save as you type.
                {{/unless}}
                {{this.progress}}
              </p>
            </header>
            {{#each this.questions key='id' as |question|}}
              <AnswerField
                @question={{question}}
                @answer={{this.answerOf question}}
                @person={{this.personOn question}}
                @readOnly={{@readOnly}}
                @onAnswer={{fn this.answer question}}
                {{on 'focusin' (fn this.enter question)}}
                {{on 'focusout' this.leave}}
              />
            {{/each}}
          </form>
        {{/if}}
      </div>
      {{#if this.deleted}}
        <UndoMessage @what={{this.deleted}} @onUndo={{this.undo}} @onEnd={{this.endMessage}} />
      {{/if}}
    </div>
  </template>
}

export default FormPane
