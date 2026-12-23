// The engine of the blur did not start: the camera continues without it, and a note says so.
import { MeetingCall } from '@inlay-ts/ember'
import type { VideoEffect } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { fakeAudio, FakeCall, fakeVideo, memoryMeeting, nameOf } from './meeting-fakes.ts'

const call = new FakeCall()
call.publish('video', fakeVideo('Ana'))
call.publish('audio', fakeAudio())
call.join()
call.addPeer('ben', { colour: '#581c87' })
const meeting = memoryMeeting()
const blur: VideoEffect = {
  start: () => Promise.reject(new Error('The model did not load.')),
}
const store = {
  getItem: () => JSON.stringify({ effect: 'light' }),
  setItem: () => undefined,
}

export const story = { name: 'Inlay/Meeting/Call, blur did not start' }

export const template = <template>
  <Surface @title="The blur did not start. Ana's camera continues, and she can try again.">
    <MeetingCall
      @call={{call}}
      @name="Ana Lima"
      @nameOf={{nameOf}}
      @meeting={{meeting}}
      @user="ana"
      @videoEffect={{blur}}
      @store={{store}}
    />
  </Surface>
</template>
