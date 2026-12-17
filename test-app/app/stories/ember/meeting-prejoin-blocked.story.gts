// The check when the browser gives no camera and no microphone. The person can still join.
import { MeetingPrejoin } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { FakeDevices } from './meeting-fakes.ts'

const devices = new FakeDevices()
devices.blocked = true
const join = () => undefined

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
  </Surface>
</template>
