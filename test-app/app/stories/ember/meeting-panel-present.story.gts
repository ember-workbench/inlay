// The side panel of a meeting while an other person presents: Ben presents the sprint board, and
// Ana can follow him. The Documents tab lists the two documents of the meeting (WI-B4).
import { tracked } from '@glimmer/tracking'
import { MeetingPanel } from '@inlay-ts/ember'
import type { MeetingDocument } from '@inlay-ts/core'
import Surface from './surface.gts'
import { memoryMeeting } from './meeting-fakes.ts'

const NOW = 1_800_000_000_000
const now = () => NOW
const meeting = memoryMeeting()
meeting.openDocument({ id: 'd1', doc: 'board-42', kind: 'board', title: 'Sprint board' })
meeting.openDocument({ id: 'd2', doc: 'poll-7', kind: 'poll', title: 'Lunch' })
meeting.present({ user: 'ben', name: 'Ben Okafor', document: 'd1', at: NOW - 5000 })

/** The host app opens the document beside the call. The story shows its title, for the tests. */
class Opened {
  @tracked title = ''
}
const opened = new Opened()
const openDocument = (document: MeetingDocument) => (opened.title = document.title)

export const story = { name: 'Inlay/Meeting/Panel/Present' }

export const template = <template>
  <Surface @title="Ben presents the sprint board. Ana can follow him.">
    <MeetingPanel
      @meeting={{meeting}}
      @user="ana"
      @name="Ana Lima"
      @now={{now}}
      @onOpenDocument={{openDocument}}
    />
    <p data-test-opened>{{opened.title}}</p>
  </Surface>
</template>
