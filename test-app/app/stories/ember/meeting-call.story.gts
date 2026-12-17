// A call of three people in the grid view. Chi has no camera. The media is fake (NFR-B1).
import { MeetingCall } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { fakeAudio, FakeCall, FakeDevices, fakeVideo, nameOf } from './meeting-fakes.ts'

const call = new FakeCall()
call.publish('video', fakeVideo('Ana'))
call.publish('audio', fakeAudio())
call.join()
call.addPeer('ben', { colour: '#581c87' })
call.addPeer('chi', { camera: false })
const devices = new FakeDevices()

export const story = { name: 'Inlay/Meeting/Call, grid' }

export const template = <template>
  <Surface @title="Ana, Ben and Chi in a call. Chi has no camera.">
    <MeetingCall @call={{call}} @name="Ana Lima" @nameOf={{nameOf}} @devices={{devices}} />
  </Surface>
</template>
