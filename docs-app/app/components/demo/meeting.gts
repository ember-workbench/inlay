// The demo of the meeting kind (WI-B11): the room of the page, and the side panel of the meeting
// in each pane, with the call of `@dovetail-ts/call` above it (DemoMeetingCall).
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { Badge, Button } from '@ember-joinery/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { createDoc, openDoc } from '@inlay-ts/core'
import type { Meeting } from '@inlay-ts/core'
import { MeetingPanel } from '@inlay-ts/ember'
import { board } from '@inlay-ts/lattice'
import type { Board, Card } from '@inlay-ts/lattice'
import type { MeetingTexts } from '@inlay-ts/ember'
import { DEMO_MAP } from '../../demos/room.ts'
import AppWindow from './app-window.gts'
import { PLAN_LANES, addCard, tagsOn } from './board-data.ts'
import BoardLanes from './board-lanes.gts'
import DemoMeetingCall from './meeting-call.gts'
import DemoRoom from './room.gts'

/** One meeting model for each document, so each pane keeps one listener. */
const MEETINGS = new WeakMap<DocHandle, Meeting>()
function meetingOf(handle: DocHandle): Meeting {
  const meeting = MEETINGS.get(handle) ?? openDoc(handle, 'meeting')
  MEETINGS.set(handle, meeting)
  return meeting
}

/** A different user for each pane and each browser, so each pane has its own hand. */
const USERS = new Map<string, string>()
function userOf(name: string): string {
  const user = USERS.get(name) ?? `${name.toLowerCase()}-${crypto.randomUUID()}`
  USERS.set(name, user)
  return user
}

/** The name of the panel says whose pane it is. */
const textsOf = (name: string): Partial<MeetingTexts> => ({ panel: `Meeting panel of ${name}` })

function seedMeeting(handle: DocHandle): void {
  createDoc(handle, 'meeting')
  handle.map(DEMO_MAP).set('title', 'Weekly')
  const meeting = openDoc(handle, 'meeting')
  meeting.setup({ title: 'Weekly', tenant: 'demo', host: userOf('Ana') })
  meeting.addAgendaItem({ id: 'news', title: 'News' })
  meeting.addAgendaItem({ id: 'plans', title: 'Plans for January' })
  meeting.setAgendaDone('news', true)
  meeting.say({
    id: 'welcome',
    user: userOf('Ana'),
    name: 'Ana',
    text: 'Welcome to the weekly meeting.',
    at: Date.now(),
  })
  meeting.addAgendaItem({ id: 'budget', title: 'The budget' })
  meeting.say({
    id: 'plan',
    user: userOf('Ben'),
    name: 'Ben',
    text: 'I can present the plan for January.',
    at: Date.now() + 1,
  })
  meeting.openDocument({ id: 'plan', doc: 'plan-2027', kind: 'board', title: 'The plan' })
  seedPlan(handle)
}

/** Writes the cards of the document `The plan`. */
function seedPlan(handle: DocHandle): void {
  const cards = planOf(handle)
  cards.add({
    id: 'p1',
    title: 'Book the venue',
    status: 'next',
    ...tagsOn('Site'),
    assignee: 'Ali Ono',
    due: '2027-01-12',
  })
  cards.add({
    id: 'p2',
    title: 'Plan the January release',
    status: 'now',
    ...tagsOn('Relay'),
    assignee: 'Mara Kim',
    due: '2027-01-08',
  })
  cards.add({ id: 'p3', title: 'Review the budget', status: 'now', assignee: 'Jo Grant' })
  cards.add({
    id: 'p4',
    title: 'Choose the date',
    status: 'done',
    ...tagsOn('Docs'),
    assignee: 'Rui Tan',
    due: '2026-12-22',
  })
}

/**
 * The cards of the document `The plan`. A real app opens the document `doc` of a meeting
 * document from its relay. The demo has one document for each room, so the cards are in a map
 * of the meeting document.
 */
const planOf = (handle: DocHandle) => board(handle.map('demo:plan'), { lane: 'status' })

/**
 * The stage above the tiles: the document that a person presents, as each person sees it. Only
 * the presenter can change it: each other person sees it view only. The presenter stops the
 * presentation here. The demo can show a board. A different kind shows its title only.
 */
class Presented extends Component<{ Args: { handle: DocHandle; name: string } }> {
  readonly cards: Board
  @tracked items: Card[]
  /** Changes at each change of the meeting, so the presentation is read again. */
  @tracked private changes = 0

  constructor(owner: Owner, args: { handle: DocHandle; name: string }) {
    super(owner, args)
    this.cards = planOf(args.handle)
    this.items = this.cards.items()
    registerDestructor(
      this,
      this.cards.onChange(() => (this.items = this.cards.items())),
    )
    registerDestructor(
      this,
      meetingOf(args.handle).onChange(() => this.changes++),
    )
  }

  /** Adds a card to a lane of the plan. */
  add = (lane: string) => addCard(this.cards, lane)

  get presented() {
    void this.changes
    const meeting = meetingOf(this.args.handle)
    const presentation = meeting.presentation()
    const document = meeting.documents().find(open => open.id === presentation?.document)
    if (!presentation || !document) return undefined
    return {
      by: presentation.name,
      title: document.title,
      board: document.kind === 'board',
      viewOnly: presentation.user !== userOf(this.args.name),
    }
  }

  stop = () => meetingOf(this.args.handle).stopPresenting(userOf(this.args.name))

  <template>
    {{#if this.presented}}
      <section class='demo-meeting-presented' aria-label='Presented to {{@name}}'>
        <p data-test-demo-meeting-presented>
          <strong>{{this.presented.by}}</strong>
          presents
          {{this.presented.title}}
          {{#if this.presented.viewOnly}}
            <Badge @variant='outline' data-test-demo-meeting-view-only>View only</Badge>
          {{else}}
            <Button
              @size='sm'
              @variant='outline'
              data-test-demo-meeting-stop
              {{on 'click' this.stop}}
            >Stop presenting</Button>
          {{/if}}
        </p>
        {{#if this.presented.board}}
          {{! Read-only for a person who does not present: the board has no @onMove and no add
              button, so a card does not move. A screen reader reads the board. }}
          <div data-test-demo-meeting-stage>
            <BoardLanes
              @cards={{this.cards}}
              @items={{this.items}}
              @label='The plan of {{@name}}'
              @lanes={{PLAN_LANES}}
              @readOnly={{this.presented.viewOnly}}
              @onAdd={{unless this.presented.viewOnly this.add}}
            />
          </div>
        {{/if}}
      </section>
    {{/if}}
  </template>
}

/**
 * The sample, with Ana as the presenter of the plan. The landing page shows the window of Ana
 * only, and only the presenter can move a card.
 */
function seedShowcase(handle: DocHandle): void {
  seedMeeting(handle)
  openDoc(handle, 'meeting').present({
    user: userOf('Ana'),
    name: 'Ana',
    document: 'plan',
    at: Date.now(),
  })
}

/**
 * A meeting in progress, for the top of the landing page (`guide/#demo=showcase`): the two people
 * are in the call with test patterns, so the page asks for no camera, and Ana presents the plan.
 */
export const ShowcaseMeetingDemo = <template>
  <DemoRoom @kind='meeting' @seed={{seedShowcase}} as |handle name place|>
    <AppWindow @app='Meeting' @handle={{handle}}>
      <div class='demo-meeting'>
        <div class='demo-meeting-stage'>
          <Presented @handle={{handle}} @name={{name}} />
          <DemoMeetingCall
            @name={{name}}
            @user={{userOf name}}
            @meeting={{meetingOf handle}}
            @place={{place}}
            @showcase={{true}}
          />
        </div>
        <MeetingPanel
          class='demo-meeting-panel'
          @meeting={{meetingOf handle}}
          @user={{userOf name}}
          @name={{name}}
          @texts={{textsOf name}}
        />
      </div>
    </AppWindow>
  </DemoRoom>
</template>

export const MeetingDemo = <template>
  <DemoRoom @kind='meeting' @seed={{seedMeeting}} as |handle name place|>
    <AppWindow @app='Meeting' @handle={{handle}}>
      <div class='demo-meeting'>
        <div class='demo-meeting-stage'>
          <Presented @handle={{handle}} @name={{name}} />
          <DemoMeetingCall
            @name={{name}}
            @user={{userOf name}}
            @meeting={{meetingOf handle}}
            @place={{place}}
          />
        </div>
        <MeetingPanel
          class='demo-meeting-panel'
          @meeting={{meetingOf handle}}
          @user={{userOf name}}
          @name={{name}}
          @texts={{textsOf name}}
        />
      </div>
    </AppWindow>
  </DemoRoom>
</template>
