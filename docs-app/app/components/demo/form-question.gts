// One question of a form in "Edit questions": its text, its type, its options, and the tools that
// move, copy and delete it.
import Component from '@glimmer/component'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { guidFor } from '@ember/object/internals'
import { Button, Icon, NativeSelect } from '@ember-joinery/ember'
import { modifier } from 'ember-modifier'
import { QUESTION_TYPES } from '@inlay-ts/core'
import type { PeerUser, Question, QuestionType } from '@inlay-ts/core'
import { PersonTag, personStyle } from './form-answer.gts'
import { focusOnce } from './focus-once.ts'
import { COPY } from './form-icons.ts'
import { ARROW_DOWN, ARROW_UP, CLOSE, PLUS, TRASH } from './icons.ts'

const TYPE_LABELS: Record<QuestionType, string> = {
  short: 'Short text',
  long: 'Long text',
  number: 'Number',
  choice: 'Choice',
  date: 'Date',
}
const typeLabel = (type: QuestionType) => TYPE_LABELS[type]

/** What the editor of a question asks of the form. */
export interface QuestionActions {
  setLabel(id: string, label: string): void
  setType(id: string, type: QuestionType): void
  setRequired(id: string, required: boolean): void
  addOption(id: string, label: string): void
  setOption(option: string, label: string): void
  removeOption(option: string): void
  move(id: string, by: -1 | 1): void
  duplicate(id: string): void
  remove(id: string): void
}

const start = modifier((input: HTMLInputElement, [on]: [boolean]) => {
  if (on) focusOnce(input, true)
})

const textOf = (event: Event) => (event.target as HTMLInputElement).value

interface QuestionEditorSignature {
  Args: {
    question: Question
    /** The number of the question, from 1. */
    number: number
    first: boolean
    last: boolean
    /** True for a new question: its text takes the focus. */
    starts: boolean
    person: PeerUser | undefined
    actions: QuestionActions
  }
  Element: HTMLElement
}

export class QuestionEditor extends Component<QuestionEditorSignature> {
  readonly id = guidFor(this)

  get isChoice(): boolean {
    return this.args.question.type === 'choice'
  }

  /** A choice has two options or more. */
  get canRemoveOption(): boolean {
    return this.args.question.options.length > 2
  }

  setLabel = (event: Event) => this.args.actions.setLabel(this.args.question.id, textOf(event))

  setType = (value: string) => {
    const type = QUESTION_TYPES.find(one => one === value)
    if (type) this.args.actions.setType(this.args.question.id, type)
  }

  setRequired = (event: Event) =>
    this.args.actions.setRequired(this.args.question.id, (event.target as HTMLInputElement).checked)

  setOption = (option: string, event: Event) => this.args.actions.setOption(option, textOf(event))

  addOption = () => {
    const { question, actions } = this.args
    actions.addOption(question.id, `Option ${question.options.length + 1}`)
  }

  <template>
    <section
      class='form-app-editor'
      aria-label='Question {{@number}}'
      style={{personStyle @person}}
      data-person={{if @person 'true'}}
      data-test-form-question
      ...attributes
    >
      <div class='form-app-editor-row'>
        <input
          class='form-app-editor-label'
          aria-label='Text of question {{@number}}'
          placeholder='Write a question'
          autocomplete='off'
          value={{@question.label}}
          {{start @starts}}
          {{on 'input' this.setLabel}}
        />
        <NativeSelect
          aria-label='Type of question {{@number}}'
          @value={{@question.type}}
          @onValueChange={{this.setType}}
          as |s|
        >
          {{#each QUESTION_TYPES as |type|}}
            <s.Option @value={{type}}>{{typeLabel type}}</s.Option>
          {{/each}}
        </NativeSelect>
      </div>
      {{#if this.isChoice}}
        <ul class='form-app-editor-options' aria-label='Options of question {{@number}}'>
          {{#each @question.options key='id' as |option|}}
            <li>
              <span class='form-app-editor-dot' aria-hidden='true'></span>
              <input
                aria-label='Text of the option'
                autocomplete='off'
                value={{option.label}}
                {{on 'input' (fn this.setOption option.id)}}
              />
              {{#if this.canRemoveOption}}
                <Button
                  @variant='ghost'
                  @size='icon-sm'
                  aria-label='Remove the option {{option.label}}'
                  {{on 'click' (fn @actions.removeOption option.id)}}
                ><Icon @icon={{CLOSE}} @size={{16}} /></Button>
              {{/if}}
            </li>
          {{/each}}
          <li>
            <Button @variant='ghost' @size='sm' {{on 'click' this.addOption}}>
              <Icon @icon={{PLUS}} @size={{16}} />
              Add an option
            </Button>
          </li>
        </ul>
      {{/if}}
      <div class='form-app-editor-row form-app-editor-foot'>
        <label class='form-app-check'>
          <input type='checkbox' checked={{@question.required}} {{on 'change' this.setRequired}} />
          Required
        </label>
        <PersonTag @person={{@person}} />
        <span class='form-app-editor-tools'>
          <Button
            @variant='ghost'
            @size='icon-sm'
            aria-label='Move question {{@number}} up'
            title='Move up'
            disabled={{@first}}
            {{on 'click' (fn @actions.move @question.id -1)}}
          ><Icon @icon={{ARROW_UP}} @size={{16}} /></Button>
          <Button
            @variant='ghost'
            @size='icon-sm'
            aria-label='Move question {{@number}} down'
            title='Move down'
            disabled={{@last}}
            {{on 'click' (fn @actions.move @question.id 1)}}
          ><Icon @icon={{ARROW_DOWN}} @size={{16}} /></Button>
          <Button
            @variant='ghost'
            @size='icon-sm'
            aria-label='Duplicate question {{@number}}'
            title='Duplicate'
            {{on 'click' (fn @actions.duplicate @question.id)}}
          ><Icon @icon={{COPY}} @size={{16}} /></Button>
          <Button
            @variant='ghost'
            @size='icon-sm'
            aria-label='Delete question {{@number}}'
            title='Delete'
            {{on 'click' (fn @actions.remove @question.id)}}
          ><Icon @icon={{TRASH}} @size={{16}} /></Button>
        </span>
      </div>
    </section>
  </template>
}
