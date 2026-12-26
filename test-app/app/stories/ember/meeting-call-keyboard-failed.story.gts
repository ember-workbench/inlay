// The removal of the keyboard sound did not start: the microphone continues without it, and a
// note says so.
import { MeetingCall } from '@inlay-ts/ember'
import type { SoundEffect } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { fakeAudio, FakeCall, fakeVideo, memoryMeeting, nameOf } from './meeting-fakes.ts'

const call = new FakeCall()
call.publish('video', fakeVideo('Ana'))
call.publish('audio', fakeAudio())
call.join()
call.addPeer('ben', { colour: '#581c87' })
const meeting = memoryMeeting()
const sound: SoundEffect = {
  start: () => Promise.reject(new Error('The browser did not start its audio.')),
}
const store = {
  getItem: () => JSON.stringify({ noKeyboard: true }),
  setItem: () => undefined,
}

export const story = { name: 'Inlay/Meeting/Call, keyboard sound not removed' }

export const template = <template>
  <Surface @title="The filter did not start. Ana's microphone continues without it.">
    <MeetingCall
      @call={{call}}
      @name="Ana Lima"
      @nameOf={{nameOf}}
      @meeting={{meeting}}
      @user="ana"
      @soundEffect={{sound}}
      @store={{store}}
    />
  </Surface>
</template>
