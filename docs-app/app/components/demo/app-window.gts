// The window of an app in a demo pane: the frame of a web app around each kind. The title
// bar has the app, the name of the file (a key of the document, so each person can rename it)
// and the people in the document. The toolbar, the body and the status come from the pane.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { guidFor } from '@ember/object/internals'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { htmlSafe } from '@ember/template'
import { Button, Icon, StatusBar, TitleBar, WindowFrame } from '@ember-joinery/ember'
import type { IconNode } from '@ember-joinery/ember/components/icon'
import type { DocHandle } from '@dovetail-ts/crdt'
import { DEMO_MAP } from '../../demos/room.ts'
import {
  BOARD,
  CODE,
  DOCS,
  FORM,
  MAP,
  MEETING,
  OUTLINE,
  POLL,
  SHEETS,
  SLIDES,
  WHITEBOARD,
} from './icons.ts'
import { initialOf, localUser, peopleOf } from './people.ts'
import type { PeerUser } from '@inlay-ts/core'
import './office.css'

export type AppName =
  | 'Docs'
  | 'Sheets'
  | 'Slides'
  | 'Board'
  | 'Outline'
  | 'Poll'
  | 'Form'
  | 'Whiteboard'
  | 'Code'
  | 'Map'
  | 'Meeting'

/** The apps that are dark in each scheme, as a code editor and a call are. */
const DARK_APPS: readonly AppName[] = ['Code', 'Meeting']

const ICONS: Record<AppName, IconNode> = {
  Docs: DOCS,
  Sheets: SHEETS,
  Slides: SLIDES,
  Board: BOARD,
  Outline: OUTLINE,
  Poll: POLL,
  Form: FORM,
  Whiteboard: WHITEBOARD,
  Code: CODE,
  Map: MAP,
  Meeting: MEETING,
}

/** The documents of a meeting: the meeting draws the name, the people and Share of each one. */
const IN_MEETING = new WeakSet<DocHandle>()

/** Tells the windows that `handle` is a document of a meeting. Call it before the document shows. */
export const showInMeeting = (handle: DocHandle) => void IN_MEETING.add(handle)

export interface AppWindowSignature {
  Args: {
    /** The app of the window. */
    app: AppName
    /** The document of the pane. Its map `demo` keeps the name of the file. */
    handle: DocHandle
    /** The state of the document for the status bar, for example `120 words`. */
    status?: string
  }
  Blocks: {
    /** The toolbar row under the title. */
    toolbar: []
    /** The pane beside the body, for example the slides of a deck. */
    sidebar: []
    /** The content of the window. */
    default: []
  }
  Element: HTMLElement
}

export default class AppWindow extends Component<AppWindowSignature> {
  /** Changes at each change of the name of the file or of the awareness. */
  @tracked private changes = 0
  readonly titleId = `demo-window-${guidFor(this)}`

  constructor(owner: Owner, args: AppWindowSignature['Args']) {
    super(owner, args)
    const stops = [
      args.handle.map(DEMO_MAP).onChange(() => this.changes++),
      args.handle.awareness.onChange(() => this.changes++),
    ]
    registerDestructor(this, () => stops.forEach(stop => stop()))
  }

  /** In a meeting, the tab has the name, and the row of the meeting has the people and Share. */
  get inMeeting(): boolean {
    return IN_MEETING.has(this.args.handle)
  }

  get icon(): IconNode {
    return ICONS[this.args.app]
  }

  get dark(): boolean {
    return DARK_APPS.includes(this.args.app)
  }

  get title(): string {
    void this.changes
    const title = this.args.handle.map(DEMO_MAP).get('title')
    return typeof title === 'string' ? title : ''
  }

  get people(): PeerUser[] {
    void this.changes
    return peopleOf(this.args.handle.awareness)
  }

  /** The name of the person of this pane: two windows of one app have different names. */
  get me(): string {
    void this.changes
    return localUser(this.args.handle.awareness)?.name ?? ''
  }

  get peopleCount(): string {
    const count = this.people.length
    return count === 1 ? '1 person here' : `${count} people here`
  }

  rename = (event: Event) => {
    const value = (event.target as HTMLInputElement).value
    this.args.handle.map(DEMO_MAP).set('title', value)
  }

  /** The room of the page hears this event: it starts a room, or copies the link of the room. */
  share = (event: Event) => {
    event.currentTarget?.dispatchEvent(new CustomEvent('demo-share', { bubbles: true }))
  }

  /** The color of a person is a hex color (`peopleOf` checks it), so it is safe in a style. */
  colorOf = (person: PeerUser) => htmlSafe(`--demo-person: ${person.color}`)

  <template>
    <WindowFrame
      class='demo-window {{if this.dark "dark"}}'
      @titleId={{this.titleId}}
      data-app={{@app}}
      data-test-demo-app-window
      ...attributes
      as |frame|
    >
      {{#if this.inMeeting}}
        <h4 class='demo-window-hidden' id={{this.titleId}}>{{@app}} of {{this.me}}</h4>
        {{#if (has-block 'toolbar')}}
          <frame.TitleBar class='demo-window-tools'>{{yield to='toolbar'}}</frame.TitleBar>
        {{/if}}
      {{else}}
        <frame.TitleBar>
          <TitleBar
            @variant={{if (has-block 'toolbar') 'expanded' 'unified'}}
            @draggable={{false}}
            @inactive={{false}}
            as |bar|
          >
            <bar.Leading>
              <span class='demo-window-app' aria-hidden='true'>
                <Icon @icon={{this.icon}} @size={{16}} />
              </span>
              <bar.Title @as='h4' id={{this.titleId}}>
                <span data-test-demo-app-name>{{@app}}</span>
                {{#if this.me}}<span class='demo-window-hidden'> of {{this.me}}</span>{{/if}}
              </bar.Title>
            </bar.Leading>
            <bar.Center>
              <input
                class='demo-window-file'
                aria-label='File name'
                value={{this.title}}
                {{on 'input' this.rename}}
              />
            </bar.Center>
            <bar.Trailing>
              <ul class='demo-window-people' aria-label='People in the file'>
                {{#each this.people as |person|}}
                  <li
                    class='demo-window-person'
                    style={{this.colorOf person}}
                    title={{person.name}}
                    data-initial={{initialOf person.name}}
                    data-test-demo-app-person
                  ><span class='demo-window-hidden'>{{person.name}}</span></li>
                {{/each}}
              </ul>
              <Button class='demo-window-share' @size='sm' {{on 'click' this.share}}>Share</Button>
            </bar.Trailing>
            {{#if (has-block 'toolbar')}}
              <bar.Toolbar>
                {{yield to='toolbar'}}
              </bar.Toolbar>
            {{/if}}
          </TitleBar>
        </frame.TitleBar>
      {{/if}}
      {{#if (has-block 'sidebar')}}
        <frame.Sidebar>{{yield to='sidebar'}}</frame.Sidebar>
      {{/if}}
      <frame.Body>{{yield}}</frame.Body>
      {{#unless this.inMeeting}}
        <frame.StatusBar>
          <StatusBar data-test-demo-app-status as |status|>
            <status.Leading><status.Item>{{@status}}</status.Item></status.Leading>
            <status.Trailing><status.Item>{{this.peopleCount}}</status.Item></status.Trailing>
          </StatusBar>
        </frame.StatusBar>
      {{/unless}}
    </WindowFrame>
  </template>
}
