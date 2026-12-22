// The call view while a person presents a document: the tile of Ben has a frame and the mark
// "Presenting".
import { MeetingCall } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { fakeAudio, FakeCall, fakeVideo, nameOf } from './meeting-fakes.ts'

const call = new FakeCall()
call.publish('video', fakeVideo('Ana'))
call.publish('audio', fakeAudio())
call.join()
call.addPeer('ben', { colour: '#581c87' })
call.addPeer('dan', { colour: '#0f766e' })

export const story = { name: 'Inlay/Meeting/Call, a person presents' }

export const template = <template>
  <Surface @title='Ben presents a document. His tile has the mark "Presenting".'>
    <MeetingCall @call={{call}} @name="Ana Lima" @nameOf={{nameOf}} @presenter="ben" />
  </Surface>
</template>
