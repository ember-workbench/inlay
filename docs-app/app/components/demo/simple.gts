// The demos of the outline, the poll, the form and the code (work item I14). Each one is the room
// of the page and the two panes of the kind.
import { get, set } from '@ember/object'
import { Form } from '@ember-formwright/ember'
import '@ember-formwright/ember/theme.css'
import type { DocHandle } from '@dovetail-ts/crdt'
import { mountCode } from '@inlay-ts/codemirror'
import { createDoc, openDoc } from '@inlay-ts/core'
import type { PresenceAwareness } from '@inlay-ts/core'
import { Code, Outline, Poll } from '@inlay-ts/ember'
import { formAnswers } from '@inlay-ts/formwright'
import { DEMO_MAP } from '../../demos/room.ts'
import AppWindow from './app-window.gts'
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

function seedOutline(handle: DocHandle): void {
  createDoc(handle, 'outline')
  handle.map(DEMO_MAP).set('title', 'Release plan')
  const items = openDoc(handle, 'outline')
  items.put({ id: 'plan', title: 'Plan the release' })
  items.put({ id: 'prd', title: 'Write the PRD' }, { parent: 'plan' })
  items.put({ id: 'adr', title: 'Write the ADR' }, { parent: 'plan' })
  items.put({ id: 'build', title: 'Build the outline' })
  items.put({ id: 'ship', title: 'Ship it' })
}

function seedPoll(handle: DocHandle): void {
  createDoc(handle, 'poll')
  handle.map(DEMO_MAP).set('title', 'Team lunch')
  openDoc(handle, 'poll').setup('Which day for lunch?', [
    { id: 'tue', label: 'Tuesday' },
    { id: 'thu', label: 'Thursday' },
  ])
}

function seedForm(handle: DocHandle): void {
  createDoc(handle, 'form')
  handle.map(DEMO_MAP).set('title', 'Team lunch')
  openDoc(handle, 'form').set('title', 'Team lunch')
}

function seedCode(handle: DocHandle): void {
  createDoc(handle, 'code')
  handle.map(DEMO_MAP).set('title', 'main.js')
  handle.text('code').insert(0, 'function add(a, b) {\n  return a + b\n}\n')
}

const CODE_ENGINES = ['yjs'] as const

export const OutlineDemo = <template>
  <DemoRoom @kind='outline' @seed={{seedOutline}} as |handle name|>
    <AppWindow @app='Outline' @handle={{handle}}>
      <div class='demo-docs-desk'>
        <div class='demo-docs-page demo-outline-page'>
          <Outline
            @records={{outlineOf handle}}
            @label='Outline of {{name}}'
            @awareness={{awarenessOf handle}}
          />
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
          <Poll
            @poll={{pollOf handle}}
            @user={{userOf name}}
            aria-labelledby='demo-pane-{{name}}'
          />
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
          {{#let (formOf handle) as |form|}}
            <Form
              @model={{form.answers}}
              @adapter={{form.adapter}}
              aria-label='Form of {{name}}'
              as |f|
            >
              <f.Field @for='title' @label='Title' />
              <f.Field @for='place' @label='Place' />
            </Form>
          {{/let}}
        </div>
      </div>
    </AppWindow>
  </DemoRoom>
</template>

export const CodeDemo = <template>
  <DemoRoom @kind='code' @seed={{seedCode}} @engines={{CODE_ENGINES}} as |handle name|>
    <AppWindow @app='Code' @handle={{handle}} @status='JavaScript'>
      <div class='demo-code'>
        <Code @label='{{name}}: main.js' @mount={{mountCode handle}} />
      </div>
    </AppWindow>
  </DemoRoom>
</template>
