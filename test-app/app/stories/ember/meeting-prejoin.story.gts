// The check before a person joins: a fake camera and two fake microphones (NFR-B1).
import { MeetingPrejoin } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { FakeDevices } from './meeting-fakes.ts'

const devices = new FakeDevices()
const join = () => undefined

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
  </Surface>
</template>
