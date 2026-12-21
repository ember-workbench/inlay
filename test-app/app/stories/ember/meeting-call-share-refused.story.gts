// A call where the browser refuses the screen share: the call says so, and the user can try
// again. The media is fake (NFR-B1).
import { MeetingCall } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { fakeAudio, FakeCall, FakeDevices, fakeVideo, nameOf } from './meeting-fakes.ts'

const call = new FakeCall()
call.publish('video', fakeVideo('Ana'))
call.publish('audio', fakeAudio())
call.join()
call.addPeer('ben', { colour: '#581c87' })
const devices = new FakeDevices()
devices.shareRefused = true

export const story = { name: 'Inlay/Meeting/Call, the share is refused' }

export const template = <template>
  <Surface @title="The browser refuses the screen share of Ana.">
    <MeetingCall @call={{call}} @name="Ana Lima" @nameOf={{nameOf}} @devices={{devices}} />
  </Surface>
</template>
