// The demo of a rich text document: the Docs app of the office suite. The text is the Tiptap
// field `default` of a Dovetail Yjs document, and the name of the file is a key of the map
// `demo`. Two people type at the same time, and each one sees the caret of the other.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { on } from '@ember/modifier'
import { modifier } from 'ember-modifier'
import { Button, Icon } from '@ember-joinery/ember'
import type { Editor } from '@tiptap/core'
import type Owner from '@ember/owner'
import type { DocHandle } from '@dovetail-ts/crdt'
import { DEMO_MAP } from '../../demos/room.ts'
import AppWindow from './app-window.gts'
import Comments from './comments.gts'
import { DocComments } from './doc-comments.ts'
import EmptyState from './empty-state.gts'
import { COMMENT, DOCS } from './icons.ts'
import DemoRoom from './room.gts'
import { FormatToolbar, RichText } from './rich-text.gts'
import { bullets, heading, paragraph, RichTextState, writeRichText } from './rich-text-state.ts'
import './doc-app.css'

const DOCS_ENGINES = ['yjs'] as const

export function seedDocs(handle: DocHandle): void {
  handle.map(DEMO_MAP).set('title', 'Team plan')
  writeRichText(handle, 'default', {
    type: 'doc',
    content: [
      heading(2, 'Plan for the quarter'),
      paragraph(
        'Two people edit this document at the same time. Type in one window: the text shows in the other window, with your caret.',
      ),
      heading(3, 'Goals'),
      bullets('Ship the office demos', 'Write the guide pages', 'Measure the latency'),
      heading(3, 'Notes'),
      paragraph('Select some text, then use the toolbar to make it bold or a list.'),
    ],
  })
}

interface DocsPaneSignature {
  Args: {
    handle: DocHandle
    name: string
    /** True: the text and the comments show, and a person cannot change them. No toolbar. */
    readOnly?: boolean
  }
}

export class DocsPane extends Component<DocsPaneSignature> {
  readonly text: RichTextState
  readonly comments: DocComments
  /** True while the comments are at the side of the text. */
  @tracked open = false

  constructor(owner: Owner, args: DocsPaneSignature['Args']) {
    super(owner, args)
    this.text = new RichTextState({ readOnly: args.readOnly === true })
    this.comments = new DocComments(args.handle)
    this.comments.onPick = () => {
      if (!args.readOnly) this.open = true
    }
    registerDestructor(this, () => this.comments.stop())
  }

  get status(): string {
    const words = this.text.words
    return words === 1 ? '1 word' : `${words} words`
  }

  /** The text of the button: the count, or what the button does when there is no comment. */
  get count(): string {
    const count = this.comments.open.length
    if (count === 0) return 'Comment'
    return count === 1 ? '1 comment' : `${count} comments`
  }

  /** The words that the person selects now. Each change of the editor reads them again. */
  get selected(): string {
    void this.text.changes
    return this.comments.selected
  }

  get blank(): boolean {
    void this.text.changes
    return this.text.editor?.isEmpty === true
  }

  /**
   * Puts the marks of the comments in the editor. The marks read the tracked state of the comments,
   * so this waits for the end of the render: the modifier must not run again at each change.
   */
  marks = modifier((_element: HTMLElement, [editor]: [Editor | null]) => {
    if (!editor) return
    let stop: (() => void) | undefined
    let gone = false
    void Promise.resolve().then(() => {
      if (!gone) stop = this.comments.attach(editor)
    })
    return () => {
      gone = true
      stop?.()
    }
  })

  /**
   * The button of the comments. With text in the selection it starts a comment on that text.
   * Without a selection it opens and closes the comments.
   */
  press = () => {
    this.open = this.comments.aim() || !this.open
  }

  close = () => {
    this.open = false
    this.comments.drop()
  }

  /** Ctrl+Alt+M, with Command on a Mac: a comment on the selected text. */
  key = (event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || !event.altKey || event.code !== 'KeyM') return
    if (this.args.readOnly || !this.comments.aim()) return
    event.preventDefault()
    this.open = true
  }

  <template>
    <AppWindow @app='Docs' @handle={{@handle}} @status={{this.status}}>
      <:toolbar>
        {{#unless @readOnly}}
          <div class='doc-app-tools'>
            <FormatToolbar @state={{this.text}} @label='Format of {{@name}}' />
            <span class='doc-app-line' aria-hidden='true'></span>
            <Button
              class='doc-app-comments'
              @variant='ghost'
              @size='sm'
              aria-expanded={{if this.open 'true' 'false'}}
              title='Select text to comment on it (Ctrl+Alt+M)'
              {{on 'click' this.press}}
            ><Icon @icon={{COMMENT}} @size={{16}} />{{this.count}}</Button>
          </div>
        {{/unless}}
      </:toolbar>
      <:default>
        <div class='doc-app' {{this.marks this.text.editor}} {{on 'keydown' this.key}}>
          <div class='doc-app-page demo-docs-page'>
            <RichText
              class='doc-app-text'
              @state={{this.text}}
              @handle={{@handle}}
              @field='default'
              @label='Document of {{@name}}'
            />
            {{#if this.blank}}
              <EmptyState
                class='doc-app-blank'
                @icon={{DOCS}}
                @title='Nothing written yet'
                @hint='Type here, or paste your notes'
              />
            {{/if}}
          </div>
          {{#if this.open}}
            <Comments
              @comments={{this.comments}}
              @name={{@name}}
              @selected={{this.selected}}
              @onStart={{this.comments.aim}}
              @onClose={{this.close}}
            />
          {{/if}}
        </div>
      </:default>
    </AppWindow>
  </template>
}

export const DocsDemo = <template>
  <DemoRoom @kind='docs' @seed={{seedDocs}} @engines={{DOCS_ENGINES}} as |handle name|>
    <DocsPane @handle={{handle}} @name={{name}} />
  </DemoRoom>
</template>
