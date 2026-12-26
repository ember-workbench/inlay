// One question of a form in "Fill in": its label, its field, and the name of a different person who
// is in it.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { guidFor } from '@ember/object/internals'
import { htmlSafe } from '@ember/template'
import type { TOC } from '@ember/component/template-only'
import type { Answer, PeerUser, Question, QuestionType } from '@inlay-ts/core'
import { inkOn } from './ink-on.ts'

const firstName = ({ name }: PeerUser) => name.trim().split(/\s+/)[0] ?? ''

/** The colour is a hex colour (`selections` checks it), so it is safe in a style. */
export const personStyle = (person: PeerUser | undefined) =>
  person
    ? htmlSafe(`--form-person: ${person.color}; --form-ink: ${inkOn(person.color)}`)
    : undefined

/** The name tag of a different person in a question. */
export const PersonTag: TOC<{ Args: { person: PeerUser | undefined } }> = <template>
  {{#if @person}}
    <span class='form-app-person' title={{@person.name}} data-test-form-person>{{firstName
        @person
      }}</span>
  {{/if}}
</template>

interface AnswerFieldSignature {
  Args: {
    question: Question
    answer: Answer | undefined
    person: PeerUser | undefined
    readOnly: boolean | undefined
    onAnswer: (answer: Answer | undefined) => void
  }
  Element: HTMLElement
}

export class AnswerField extends Component<AnswerFieldSignature> {
  readonly id = guidFor(this)
  /**
   * The text of a number or a date while the person types it, or null. It can be no answer yet, as
   * `-` or the year 0002, so the document gets only a complete value.
   */
  @tracked private draft: string | null = null
  /** True while the person types a date. A date from the calendar of the browser has no keys. */
  #types = false

  is = (type: QuestionType) => this.args.question.type === type
  isChosen = (id: string) => this.args.answer === id

  get value(): string {
    return this.draft ?? String(this.args.answer ?? '')
  }

  get placeholder(): string {
    return this.args.readOnly ? 'No answer yet' : 'Write an answer'
  }

  /** The name of a choice is its question. The other fields have a `label` element. */
  get labelId(): string {
    return `${this.id}-label`
  }

  write = (event: Event) =>
    this.args.onAnswer((event.target as HTMLInputElement | HTMLTextAreaElement).value)

  writeNumber = (event: Event) => {
    const text = (event.target as HTMLInputElement).value
    this.draft = text
    const value = Number(text.trim().replace(',', '.'))
    if (text.trim() === '') this.args.onAnswer(undefined)
    else if (Number.isFinite(value)) this.args.onAnswer(value)
  }

  endNumber = () => (this.draft = null)

  draftDate = (event: Event) => (this.draft = (event.target as HTMLInputElement).value)

  writeDate = () => {
    const date = this.draft
    this.draft = null
    this.#types = false
    if (date !== null && date !== (this.args.answer ?? '')) this.args.onAnswer(date)
  }

  pickDate = () => {
    if (!this.#types) this.writeDate()
  }

  dateKey = (event: KeyboardEvent) => {
    if (event.key === 'Enter') this.writeDate()
    else if (event.key !== 'Tab') this.#types = true
  }

  <template>
    <div
      class='form-app-question'
      style={{personStyle @person}}
      data-person={{if @person 'true'}}
      data-test-form-answer
      ...attributes
    >
      <div class='form-app-label'>
        {{#if (this.is 'choice')}}
          <span id={{this.labelId}}>{{@question.label}}</span>
        {{else}}
          <label for={{this.id}}>{{@question.label}}</label>
        {{/if}}
        {{#if @question.required}}<span class='form-app-required'>Required</span>{{/if}}
      </div>
      {{#if (this.is 'choice')}}
        <div
          class='form-app-options'
          role='radiogroup'
          aria-labelledby={{this.labelId}}
          aria-required={{if @question.required 'true' 'false'}}
        >
          {{#each @question.options key='id' as |option|}}
            <label class='form-app-option'>
              <input
                type='radio'
                name={{this.id}}
                value={{option.id}}
                checked={{this.isChosen option.id}}
                disabled={{@readOnly}}
                {{on 'change' (fn @onAnswer option.id)}}
              />
              <span>{{option.label}}</span>
            </label>
          {{/each}}
        </div>
      {{else}}
        <div class='form-app-box'>
          {{#if (this.is 'long')}}
            <textarea
              id={{this.id}}
              rows='3'
              placeholder={{this.placeholder}}
              readonly={{@readOnly}}
              aria-required={{if @question.required 'true' 'false'}}
              value={{this.value}}
              {{on 'input' this.write}}
            ></textarea>
          {{else if (this.is 'number')}}
            <input
              id={{this.id}}
              inputmode='decimal'
              autocomplete='off'
              placeholder={{this.placeholder}}
              readonly={{@readOnly}}
              aria-required={{if @question.required 'true' 'false'}}
              value={{this.value}}
              {{on 'input' this.writeNumber}}
              {{on 'blur' this.endNumber}}
            />
          {{else if (this.is 'date')}}
            <input
              id={{this.id}}
              type='date'
              readonly={{@readOnly}}
              aria-required={{if @question.required 'true' 'false'}}
              value={{this.value}}
              {{on 'input' this.draftDate}}
              {{on 'change' this.pickDate}}
              {{on 'keydown' this.dateKey}}
              {{on 'blur' this.writeDate}}
            />
          {{else}}
            <input
              id={{this.id}}
              autocomplete='off'
              placeholder={{this.placeholder}}
              readonly={{@readOnly}}
              aria-required={{if @question.required 'true' 'false'}}
              value={{this.value}}
              {{on 'input' this.write}}
            />
          {{/if}}
          <PersonTag @person={{@person}} />
        </div>
      {{/if}}
      {{#if (this.is 'choice')}}<PersonTag @person={{@person}} />{{/if}}
    </div>
  </template>
}
