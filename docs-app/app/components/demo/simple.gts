// The demos of the outline, the poll, the form and the code (work item I14). Each one is the room
// of the page and the two panes of the kind.
import type { TOC } from '@ember/component/template-only'
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { get, set } from '@ember/object'
import { Button } from '@ember-joinery/ember'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { Form } from '@ember-formwright/ember'
import '@ember-formwright/ember/theme.css'
import type { DocHandle } from '@dovetail-ts/crdt'
import { mountCode } from '@inlay-ts/codemirror'
import { createDoc, openDoc } from '@inlay-ts/core'
import type { PresenceAwareness } from '@inlay-ts/core'
import { Code, Outline, Poll } from '@inlay-ts/ember'
import type { PollSignature } from '@inlay-ts/ember'
import { formAnswers } from '@inlay-ts/formwright'
import { DEMO_MAP } from '../../demos/room.ts'
import AppWindow from './app-window.gts'
import DemoRoom from './room.gts'

const outlineOf = (handle: DocHandle) => openDoc(handle, 'outline')
const pollOf = (handle: DocHandle) => openDoc(handle, 'poll')
const formOf = (handle: DocHandle) =>
  formAnswers(openDoc(handle, 'form'), { read: get, write: set })
const awarenessOf = (handle: DocHandle): PresenceAwareness => handle.awareness

/** The id of the person of this handle: the page writes it in the awareness. */
const personOf = (handle: DocHandle): string => {
  const person = awarenessOf(handle).getStates().get(handle.awareness.clientId)?.['person']
  return typeof person === 'string' ? person : ''
}

export function seedOutline(handle: DocHandle): void {
  createDoc(handle, 'outline')
  handle.map(DEMO_MAP).set('title', 'Release plan')
  const items = openDoc(handle, 'outline')
  items.put({ id: 'plan', title: 'Plan the release' })
  items.put({ id: 'prd', title: 'Write the PRD' }, { parent: 'plan' })
  items.put({ id: 'adr', title: 'Write the ADR' }, { parent: 'plan' })
  items.put({ id: 'build', title: 'Build the outline' })
  items.put({ id: 'keys', title: 'Move an item with the keyboard' }, { parent: 'build' })
  items.put({ id: 'order', title: 'Keep the order of the items' }, { parent: 'build' })
  items.put({ id: 'ship', title: 'Ship it' })
  items.put({ id: 'notes', title: 'Write the release notes' }, { parent: 'ship' })
  items.put({ id: 'tell', title: 'Tell the team' })
}

export function seedPoll(handle: DocHandle): void {
  createDoc(handle, 'poll')
  handle.map(DEMO_MAP).set('title', 'Team lunch')
  openDoc(handle, 'poll').setup('Which day for lunch?', [
    { id: 'tue', label: 'Tuesday' },
    { id: 'thu', label: 'Thursday' },
    { id: 'fri', label: 'Friday' },
  ])
}

export function seedForm(handle: DocHandle): void {
  createDoc(handle, 'form')
  handle.map(DEMO_MAP).set('title', 'Team lunch')
  openDoc(handle, 'form').set('title', 'Team lunch')
}

const MAIN_JS = `import { subtract } from './math.js'

function add(a, b) {
  return a + b
}

console.log(add(2, 3), subtract(5, 2))
`
const MATH_JS = `export function subtract(a, b) {
  return a - b
}
`

/** A file of the code project: its name, and the text of the document that keeps it. */
interface CodeFile {
  name: string
  /** The name of the text. The first file is the default text of the code kind. */
  text?: string
}
const MAIN: CodeFile = { name: 'main.js' }
const MATH = { name: 'math.js', text: 'file:math.js' }
const FILES: readonly CodeFile[] = [MAIN, MATH]

export function seedCode(handle: DocHandle): void {
  createDoc(handle, 'code')
  handle.map(DEMO_MAP).set('title', 'inlay-demo')
  handle.text('code').insert(0, MAIN_JS)
  handle.text(MATH.text).insert(0, MATH_JS)
}

const CODE_ENGINES = ['yjs'] as const

/** One pane of a kind, on the document of `handle`. The meet page shows them too. */
interface Pane {
  Args: {
    handle: DocHandle
    name: string
    /** True: the content shows, and a person cannot change it. The stage of the meet page. */
    readOnly?: boolean
  }
  Element: HTMLElement
}

export const OutlinePane = <template>
  <Outline
    @records={{outlineOf @handle}}
    @label='Outline of {{@name}}'
    @awareness={{awarenessOf @handle}}
    @readOnly={{@readOnly}}
  />
</template> satisfies TOC<Pane>

/** Give it a name: `aria-label`, or `aria-labelledby`. */
export const PollPane = <template>
  <Poll
    @poll={{pollOf @handle}}
    @user={{personOf @handle}}
    @awareness={{awarenessOf @handle}}
    @readOnly={{@readOnly}}
    @showVoters={{@showVoters}}
    @draft={{@draft}}
    @onAnnounce={{@onAnnounce}}
    ...attributes
  />
</template> satisfies TOC<{
  Args: Pane['Args'] & Pick<PollSignature['Args'], 'showVoters' | 'draft' | 'onAnnounce'>
  Element: Pane['Element']
}>

export const FormPane = <template>
  {{#let (formOf @handle) as |form|}}
    <Form
      @model={{form.answers}}
      @adapter={{form.adapter}}
      @readonly={{@readOnly}}
      aria-label='Form of {{@name}}'
      as |f|
    >
      <f.Field @for='title' @label='Title' />
      <f.Field @for='place' @label='Place' />
    </Form>
  {{/let}}
</template> satisfies TOC<Pane>

/** The extensions of a read-only editor: a person can read the code, and cannot change it. */
const READ_ONLY = [EditorState.readOnly.of(true), EditorView.editable.of(false)]

/** The editor of the code on `handle`, read-only when `readOnly` is true. */
const codeOf = (handle: DocHandle, readOnly: boolean | undefined) =>
  mountCode(handle, readOnly ? { extensions: READ_ONLY } : {})

export const CodePane = <template>
  <Code @label='{{@name}}: main.js' @mount={{codeOf @handle @readOnly}} />
</template> satisfies TOC<Pane>

export const OutlineDemo = <template>
  <DemoRoom @kind='outline' @seed={{seedOutline}} as |handle name|>
    <AppWindow @app='Outline' @handle={{handle}}>
      <div class='demo-docs-desk'>
        <div class='demo-docs-page demo-outline-page'>
          <OutlinePane @handle={{handle}} @name={{name}} />
        </div>
      </div>
    </AppWindow>
  </DemoRoom>
</template>

export const PollDemo = <template>
  <DemoRoom @kind='poll' @seed={{seedPoll}} as |handle name|>
    <AppWindow @app='Poll' @handle={{handle}} @status='Live poll'>
      <div class='demo-poll-desk'>
        <div class='demo-poll-stage'>
          <PollPane @handle={{handle}} @name={{name}} aria-labelledby='demo-pane-{{name}}' />
        </div>
      </div>
    </AppWindow>
  </DemoRoom>
</template>

export const FormDemo = <template>
  <DemoRoom @kind='form' @seed={{seedForm}} as |handle name|>
    <AppWindow @app='Form' @handle={{handle}}>
      <div class='demo-docs-desk'>
        <div class='demo-form-card'>
          <FormPane @handle={{handle}} @name={{name}} />
        </div>
      </div>
    </AppWindow>
  </DemoRoom>
</template>

/**
 * The Code app: the files of a project beside the editor. Each file is one text of the document,
 * so two people can edit different files, or the same file, at the same time.
 */
class CodeApp extends Component<{ Args: { handle: DocHandle; name: string } }> {
  @tracked file = MAIN
  readonly #mounts = new Map<string, ReturnType<typeof mountCode>>()

  /** The open file as a list of one item: a different file makes a new editor. */
  get open(): CodeFile[] {
    return [this.file]
  }

  choose = (file: CodeFile) => (this.file = file)
  currentOf = (file: CodeFile) => (file === this.file ? 'true' : undefined)

  /** One mount function for each file, so a render does not make the editor again. */
  mountOf = (file: CodeFile) => {
    const made = this.#mounts.get(file.name)
    if (made) return made
    // A long line wraps, so the editor has no horizontal scroll region.
    const mount = mountCode(this.args.handle, {
      extensions: [EditorView.lineWrapping],
      ...(file.text ? { name: file.text } : {}),
    })
    this.#mounts.set(file.name, mount)
    return mount
  }

  <template>
    <AppWindow @app='Code' @handle={{@handle}} @status='JavaScript'>
      <:sidebar>
        <nav class='demo-code-files' aria-label='Files of {{@name}}'>
          {{#each FILES as |file|}}
            <Button
              @variant='ghost'
              @size='sm'
              aria-current={{this.currentOf file}}
              {{on 'click' (fn this.choose file)}}
            >{{file.name}}</Button>
          {{/each}}
        </nav>
      </:sidebar>
      <:default>
        <div class='demo-code'>
          {{#each this.open key='name' as |file|}}
            <Code @label='{{@name}}: {{file.name}}' @mount={{this.mountOf file}} />
          {{/each}}
        </div>
      </:default>
    </AppWindow>
  </template>
}

export const CodeDemo = <template>
  <DemoRoom @kind='code' @seed={{seedCode}} @engines={{CODE_ENGINES}} as |handle name|>
    <CodeApp @handle={{handle}} @name={{name}} />
  </DemoRoom>
</template>
