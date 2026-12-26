// The Outline app: the tool row, the outline that a person writes in, and the keys below it.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { isDestroying, registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { Button, Icon } from '@ember-joinery/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { RecordHistory, openDoc, records } from '@inlay-ts/core'
import type { Records } from '@inlay-ts/core'
import { Outline } from '@inlay-ts/ember'
import type { OutlineAction, OutlineControls } from '@inlay-ts/ember'
import EmptyState, { pasteOf, pastedLines } from './empty-state.gts'
import { ARROW_DOWN, ARROW_UP, OUTLINE, PLUS, TRASH } from './icons.ts'
import { INDENT, OUTDENT } from './outline-icons.ts'
import UndoMessage from './undo-message.gts'
import { onUndoKey } from './undo-key.ts'
import './outline-app.css'

const MOVES = [
  { action: 'out', label: 'Move out', icon: OUTDENT },
  { action: 'in', label: 'Move in', icon: INDENT },
  { action: 'up', label: 'Move up', icon: ARROW_UP },
  { action: 'down', label: 'Move down', icon: ARROW_DOWN },
] as const

const KEYS = [
  { key: 'Enter', does: 'adds' },
  { key: 'Tab', does: 'moves in' },
  { key: 'Shift Tab', does: 'moves out' },
  { key: 'Esc', does: 'ends the edit' },
]

/** A click on a tool leaves the focus in the item, so the edit goes on. */
const keepFocus = (event: Event) => event.preventDefault()

interface OutlinePaneSignature {
  Args: {
    handle: DocHandle
    name: string
    /** True: the content shows, and a person cannot change it. The stage of the meet page. */
    readOnly?: boolean
  }
  Element: HTMLElement
}

export class OutlinePane extends Component<OutlinePaneSignature> {
  readonly history: RecordHistory
  readonly items: Records
  @tracked count: number
  @tracked controls: OutlineControls | null = null
  /** The text of the item that this person deleted last, while its message shows. */
  @tracked deleted: string | null = null
  /** True: the outline starts the edit of a new item when it shows. */
  #starts = false

  constructor(owner: Owner, args: OutlinePaneSignature['Args']) {
    super(owner, args)
    this.history = new RecordHistory(openDoc(args.handle, 'outline').map)
    this.items = records(this.history.map)
    this.count = this.items.children(null).length
    registerDestructor(
      this,
      this.items.onChange(() => (this.count = this.items.children(null).length)),
    )
  }

  get empty(): boolean {
    return this.count === 0 && !this.starting
  }

  @tracked private starting = false

  /** The outline is in a render, and the tools before it read the controls: wait for its end. */
  takeControls = (controls: OutlineControls) => {
    void Promise.resolve().then(() => {
      if (isDestroying(this)) return
      this.controls = controls
      if (!this.#starts) return
      this.#starts = false
      controls.addLast()
      this.starting = false
    })
  }

  /** Adds the first item: the outline shows, and then it starts the edit. */
  start = () => {
    this.#starts = true
    this.starting = true
  }

  add = () => {
    if (this.empty) this.start()
    else this.controls?.add()
  }

  addLast = () => this.controls?.addLast()

  can = (action: OutlineAction) => this.controls?.can(action) ?? false
  cannot = (action: OutlineAction) => !this.can(action)
  run = (action: OutlineAction) => this.controls?.run(action)

  /** In an empty outline, a pasted list makes an item of each line. */
  paste = (event: ClipboardEvent) => {
    const text = this.empty && !this.args.readOnly ? pasteOf(event) : null
    if (text === null) return
    event.preventDefault()
    this.history.step(() => {
      for (const title of pastedLines(text)) this.items.put({ id: crypto.randomUUID(), title })
    })
  }

  showDeleted = (title: string) => (this.deleted = title)
  endMessage = () => (this.deleted = null)

  undo = () => {
    this.history.undo()
    this.endMessage()
  }

  redo = () => this.history.redo()

  keydown = (event: KeyboardEvent) => {
    if (!this.args.readOnly) onUndoKey(event, this)
  }

  <template>
    <div
      class='outline-app'
      role='group'
      aria-label='Outline app of {{@name}}'
      tabindex='-1'
      ...attributes
      {{on 'keydown' this.keydown}}
      {{on 'paste' this.paste}}
    >
      {{#unless @readOnly}}
        <div class='doc-tools' role='toolbar' aria-label='Tools of the outline of {{@name}}'>
          <Button
            class='doc-tools-add'
            @variant='ghost'
            @size='sm'
            {{on 'mousedown' keepFocus}}
            {{on 'click' this.add}}
          >
            <Icon @icon={{PLUS}} @size={{16}} />
            Add item
          </Button>
          {{#unless this.empty}}
            <span class='doc-tools-line' aria-hidden='true'></span>
            {{#each MOVES as |move|}}
              <Button
                @variant='ghost'
                @size='icon-sm'
                aria-label={{move.label}}
                title={{move.label}}
                disabled={{this.cannot move.action}}
                {{on 'mousedown' keepFocus}}
                {{on 'click' (fn this.run move.action)}}
              ><Icon @icon={{move.icon}} @size={{17}} /></Button>
            {{/each}}
            <span class='doc-tools-line' aria-hidden='true'></span>
            <Button
              @variant='ghost'
              @size='icon-sm'
              aria-label='Delete'
              title='Delete'
              disabled={{this.cannot 'delete'}}
              {{on 'mousedown' keepFocus}}
              {{on 'click' (fn this.run 'delete')}}
            ><Icon @icon={{TRASH}} @size={{17}} /></Button>
          {{/unless}}
        </div>
      {{/unless}}
      <div class='outline-app-body'>
        {{#if this.empty}}
          <EmptyState
            @icon={{OUTLINE}}
            @title='No items yet'
            @hint={{if @readOnly 'The first item shows here' 'Type the first one, or paste a list'}}
            @action='Add item'
            @onStart={{unless @readOnly this.start}}
          />
        {{else}}
          <div class='outline-app-column'>
            <Outline
              @records={{this.items}}
              @label='Outline of {{@name}}'
              @awareness={{@handle.awareness}}
              @readOnly={{@readOnly}}
              @history={{this.history}}
              @onDelete={{this.showDeleted}}
              @onReady={{this.takeControls}}
            />
            {{#unless @readOnly}}
              <button
                type='button'
                class='outline-app-add'
                {{on 'mousedown' keepFocus}}
                {{on 'click' this.addLast}}
              >
                <Icon @icon={{PLUS}} @size={{14}} />
                Add an item
              </button>
              <p class='outline-app-keys'>
                {{#each KEYS as |one|}}
                  <span><kbd>{{one.key}}</kbd> {{one.does}}</span>
                {{/each}}
              </p>
            {{/unless}}
          </div>
        {{/if}}
      </div>
      {{#if this.deleted}}
        <UndoMessage @what={{this.deleted}} @onUndo={{this.undo}} @onEnd={{this.endMessage}} />
      {{/if}}
    </div>
  </template>
}

export default OutlinePane
