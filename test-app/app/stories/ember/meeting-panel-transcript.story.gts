// The side panel of a meeting with the transcript on: the notice above the tabs, and the lines
// of three people.
import { MeetingPanel } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { memoryMeeting } from './meeting-fakes.ts'

const NOW = 1_800_000_000_000
const now = () => NOW
const meeting = memoryMeeting()
meeting.setTranscribing('ana', true)
meeting.addLine({ id: 'l1', user: 'ana', name: 'Ana Lima', text: 'Welcome all.', at: NOW - 60_000 })
meeting.addLine({
  id: 'l2',
  user: 'ben',
  name: 'Ben Okafor',
  text: 'The plan for January is ready.',
  at: NOW - 50_000,
})
meeting.addLine({ id: 'l3', user: 'chi', name: 'Chi Nguyen', text: 'I agree.', at: NOW - 40_000 })

export const story = { name: 'Inlay/Meeting/Panel with a transcript' }

export const template = <template>
  <Surface @title="The panel of Ana, the host. Open the Transcript tab for the lines.">
    <MeetingPanel @meeting={{meeting}} @user="ana" @name="Ana Lima" @now={{now}} />
  </Surface>
</template>
