// The user hid the own tile: the other tiles take the space, and a note brings the tile back.
// The media is fake (NFR-B1).
import { MeetingCall } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { fakeAudio, FakeCall, fakeVideo, memoryMeeting, nameOf } from './meeting-fakes.ts'

const call = new FakeCall()
call.publish('video', fakeVideo('Ana'))
call.publish('audio', fakeAudio())
call.join()
call.addPeer('ben', { colour: '#581c87' })
call.addPeer('chi', { colour: '#14532d' })
const meeting = memoryMeeting()
// The choice of the last call on this device: the own tile is hidden.
const store = {
  getItem: () => JSON.stringify({ selfHidden: true }),
  setItem: () => undefined,
}

export const story = { name: 'Inlay/Meeting/Call, self view hidden' }

export const template = <template>
  <Surface @title="Ana hid her own tile. Ben and Chi continue to see her.">
    <MeetingCall
      @call={{call}}
      @name="Ana Lima"
      @nameOf={{nameOf}}
      @meeting={{meeting}}
      @user="ana"
      @store={{store}}
    />
  </Surface>
</template>
