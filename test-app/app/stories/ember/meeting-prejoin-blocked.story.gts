// The check when the browser gives no camera and no microphone. The person can still join.
import { tracked } from '@glimmer/tracking'
import { MeetingPrejoin } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { FakeDevices } from './meeting-fakes.ts'

const devices = new FakeDevices()
devices.blocked = true
/** What the person joined with: the page shows it under the check, for the tests. */
class Joined {
  @tracked text = ''
}
const joined = new Joined()
const join = (choice: { name: string; microphone: boolean; camera: boolean }) =>
  (joined.text = `${choice.name}, microphone ${choice.microphone ? 'on' : 'off'}, camera ${choice.camera ? 'on' : 'off'}`)

export const story = {
  name: 'Inlay/Meeting/Pre-join check, no devices',
  play: async () => {
    await devices.answered
    await new Promise(resolve => setTimeout(resolve, 0))
  },
}

export const template = <template>
  <Surface @title="The browser gives no camera or microphone.">
    <MeetingPrejoin @devices={{devices}} @onJoin={{join}} />
    <p data-test-joined>{{joined.text}}</p>
  </Surface>
</template>
