// The check while a different tab has the camera: the picture quality cannot change, and a note
// under the choice says so.
import { MeetingPrejoin } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { FakeDevices } from './meeting-fakes.ts'

const devices = new FakeDevices()
devices.held = true
const join = () => undefined

export const story = {
  name: 'Inlay/Meeting/Pre-join check, camera in use',
  // The fake devices answer after the first render.
  play: async () => {
    await devices.answered
    await new Promise(resolve => setTimeout(resolve, 0))
  },
}

export const template = <template>
  <Surface @title="A different tab has the camera, so the picture quality does not change.">
    <MeetingPrejoin @devices={{devices}} @name="Ana Lima" @onJoin={{join}} />
  </Surface>
</template>
