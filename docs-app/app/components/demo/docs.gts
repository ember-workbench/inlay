// The demo of a rich text document: the Docs app of the office suite. The text is the Tiptap
// field `default` of a Dovetail Yjs document, and the name of the file is a key of the map
// `demo`. Two people type at the same time, and each one sees the caret of the other.
import Component from '@glimmer/component'
import type Owner from '@ember/owner'
import type { DocHandle } from '@dovetail-ts/crdt'
import { DEMO_MAP } from '../../demos/room.ts'
import AppWindow from './app-window.gts'
import Comments from './comments.gts'
import DemoRoom from './room.gts'
import { FormatToolbar, RichText } from './rich-text.gts'
import { bullets, heading, paragraph, RichTextState, writeRichText } from './rich-text-state.ts'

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

  constructor(owner: Owner, args: DocsPaneSignature['Args']) {
    super(owner, args)
    this.text = new RichTextState({ readOnly: args.readOnly === true })
  }

  get status(): string {
    const words = this.text.words
    return words === 1 ? '1 word' : `${words} words`
  }

  <template>
    <AppWindow @app='Docs' @handle={{@handle}} @status={{this.status}}>
      <:toolbar>
        {{#unless @readOnly}}
          <FormatToolbar @state={{this.text}} @label='Format of {{@name}}' />
        {{/unless}}
      </:toolbar>
      <:default>
        <div class='demo-docs-desk demo-docs-with-comments'>
          <div class='demo-docs-page'>
            <RichText
              @state={{this.text}}
              @handle={{@handle}}
              @field='default'
              @label='Document of {{@name}}'
            />
          </div>
          <Comments @handle={{@handle}} @name={{@name}} @readOnly={{@readOnly}} />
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
