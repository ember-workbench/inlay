// The demos of the outline, the poll, the form and the code (work item I14). Each one is the room
// of the page and the two panes of the kind.
import type { TOC } from '@ember/component/template-only'
import { get, set } from '@ember/object'
import { Form } from '@ember-formwright/ember'
import '@ember-formwright/ember/theme.css'
import type { DocHandle } from '@dovetail-ts/crdt'
import { mountCode } from '@inlay-ts/codemirror'
import { createDoc, openDoc } from '@inlay-ts/core'
import type { PresenceAwareness } from '@inlay-ts/core'
import { Code, Outline, Poll } from '@inlay-ts/ember'
import { formAnswers } from '@inlay-ts/formwright'
import DemoRoom from './room.gts'

const outlineOf = (handle: DocHandle) => openDoc(handle, 'outline')
const pollOf = (handle: DocHandle) => openDoc(handle, 'poll')
const formOf = (handle: DocHandle) =>
  formAnswers(openDoc(handle, 'form'), { read: get, write: set })
const awarenessOf = (handle: DocHandle): PresenceAwareness => handle.awareness

/** A different poll user for each pane and each browser, so each pane has its own vote. */
const USERS = new Map<string, string>()
function userOf(name: string): string {
  const user = USERS.get(name) ?? `${name.toLowerCase()}-${crypto.randomUUID()}`
  USERS.set(name, user)
  return user
}

export function seedOutline(handle: DocHandle): void {
  createDoc(handle, 'outline')
  const items = openDoc(handle, 'outline')
  items.put({ id: 'plan', title: 'Plan the release' })
  items.put({ id: 'prd', title: 'Write the PRD' }, { parent: 'plan' })
  items.put({ id: 'adr', title: 'Write the ADR' }, { parent: 'plan' })
  items.put({ id: 'build', title: 'Build the outline' })
  items.put({ id: 'ship', title: 'Ship it' })
}

export function seedPoll(handle: DocHandle): void {
  createDoc(handle, 'poll')
  openDoc(handle, 'poll').setup('Which day for lunch?', [
    { id: 'tue', label: 'Tuesday' },
    { id: 'thu', label: 'Thursday' },
  ])
}

export function seedForm(handle: DocHandle): void {
  createDoc(handle, 'form')
  openDoc(handle, 'form').set('title', 'Team lunch')
}

export function seedCode(handle: DocHandle): void {
  createDoc(handle, 'code')
  handle.text('code').insert(0, 'function add(a, b) {\n  return a + b\n}\n')
}

const CODE_ENGINES = ['yjs'] as const

/** One pane of a kind, on the document of `handle`. The meet page shows them too. */
interface Pane {
  Args: { handle: DocHandle; name: string }
  Element: HTMLElement
}

export const OutlinePane = <template>
  <Outline
    @records={{outlineOf @handle}}
    @label='Outline of {{@name}}'
    @awareness={{awarenessOf @handle}}
  />
</template> satisfies TOC<Pane>

/** Give it a name: `aria-label`, or `aria-labelledby`. */
export const PollPane = <template>
  <Poll @poll={{pollOf @handle}} @user={{userOf @name}} ...attributes />
</template> satisfies TOC<Pane>

export const FormPane = <template>
  {{#let (formOf @handle) as |form|}}
    <Form @model={{form.answers}} @adapter={{form.adapter}} aria-label='Form of {{@name}}' as |f|>
      <f.Field @for='title' @label='Title' />
      <f.Field @for='place' @label='Place' />
    </Form>
  {{/let}}
</template> satisfies TOC<Pane>

export const CodePane = <template>
  <Code @label='{{@name}}: main.js' @mount={{mountCode @handle}} />
</template> satisfies TOC<Pane>

export const OutlineDemo = <template>
  <DemoRoom @kind='outline' @seed={{seedOutline}} as |handle name|>
    <OutlinePane @handle={{handle}} @name={{name}} />
  </DemoRoom>
</template>

export const PollDemo = <template>
  <DemoRoom @kind='poll' @seed={{seedPoll}} as |handle name|>
    <PollPane @handle={{handle}} @name={{name}} aria-labelledby='demo-pane-{{name}}' />
  </DemoRoom>
</template>

export const FormDemo = <template>
  <DemoRoom @kind='form' @seed={{seedForm}} as |handle name|>
    <FormPane @handle={{handle}} @name={{name}} />
  </DemoRoom>
</template>

export const CodeDemo = <template>
  <DemoRoom @kind='code' @seed={{seedCode}} @engines={{CODE_ENGINES}} as |handle name|>
    <CodePane @handle={{handle}} @name={{name}} />
  </DemoRoom>
</template>
