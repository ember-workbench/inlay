// The demo of the meeting kind (WI-B11): the room of the page, and the side panel of the meeting
// in each pane. The demo has no call, because Dovetail has not published `@dovetail-ts/call`.
import type { DocHandle } from '@dovetail-ts/crdt'
import { createDoc, openDoc } from '@inlay-ts/core'
import type { Meeting } from '@inlay-ts/core'
import { MeetingPanel } from '@inlay-ts/ember'
import type { MeetingTexts } from '@inlay-ts/ember'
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
  meeting.openDocument({ id: 'plan', doc: 'plan-2027', kind: 'board', title: 'The plan' })
}

export const MeetingDemo = <template>
  <DemoRoom @kind='meeting' @seed={{seedMeeting}} as |handle name|>
    <MeetingPanel
      @meeting={{meetingOf handle}}
      @user={{userOf name}}
      @name={{name}}
      @texts={{textsOf name}}
    />
  </DemoRoom>
</template>
