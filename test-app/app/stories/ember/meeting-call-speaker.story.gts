// The speaker view: Dan shares his screen, so his screen is the large tile.
import { MeetingCall } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { fakeAudio, FakeCall, fakeVideo, nameOf } from './meeting-fakes.ts'

const call = new FakeCall()
call.publish('video', fakeVideo('Ana'))
call.publish('audio', fakeAudio())
call.join()
call.addPeer('ben', { colour: '#581c87' })
call.addPeer('dan', { screen: true, colour: '#0f766e' })

export const story = { name: 'Inlay/Meeting/Call, speaker view' }

export const template = <template>
  <Surface @title="The speaker view. Dan shares his screen.">
    <MeetingCall @call={{call}} @name="Ana Lima" @nameOf={{nameOf}} @layout="speaker" />
  </Surface>
</template>
