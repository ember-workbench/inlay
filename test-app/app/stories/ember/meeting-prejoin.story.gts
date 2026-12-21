// The check before a person joins: a fake camera and two fake microphones (NFR-B1).
import { tracked } from '@glimmer/tracking'
import { MeetingPrejoin } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { FakeDevices } from './meeting-fakes.ts'

const devices = new FakeDevices()
/** What the person joined with: the page shows it under the check, for the tests. */
class Joined {
  @tracked text = ''
}
const joined = new Joined()
const join = (choice: { name: string; microphone: boolean; camera: boolean }) =>
  (joined.text = `${choice.name}, microphone ${choice.microphone ? 'on' : 'off'}, camera ${choice.camera ? 'on' : 'off'}`)

export const story = {
  name: 'Inlay/Meeting/Pre-join check',
  // The fake devices answer after the first render.
  play: async () => {
    await devices.answered
    await new Promise(resolve => setTimeout(resolve, 0))
  },
}

export const template = <template>
  <Surface @title="Ana checks her camera and microphone, and types her name.">
    <MeetingPrejoin @devices={{devices}} @name="Ana Lima" @onJoin={{join}} />
    <p data-test-joined>{{joined.text}}</p>
  </Surface>
</template>
