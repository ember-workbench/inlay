// A mesh call that is full: a fifth person cannot connect. A later slice moves the meeting to
// LiveKit (DEC-4).
import { MeetingCall } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { fakeAudio, FakeCall, fakeVideo, nameOf } from './meeting-fakes.ts'

const call = new FakeCall()
call.publish('video', fakeVideo('Ana'))
call.publish('audio', fakeAudio())
call.join()
for (const peer of ['ben', 'chi', 'dan']) call.addPeer(peer)
call.setFull(true)

export const story = { name: 'Inlay/Meeting/Call, full' }

export const template = <template>
  <Surface @title="The mesh is full: the meeting has more than 4 people.">
    <MeetingCall @call={{call}} @name="Ana Lima" @nameOf={{nameOf}} />
  </Surface>
</template>
