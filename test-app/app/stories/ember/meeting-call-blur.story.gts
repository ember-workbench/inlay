// The user blurs the background: the call has the picture of the engine. The engine here is a
// fake that gives a new picture; the real one is `@inlay-ts/effects` (ADR 0013).
import { MeetingCall } from '@inlay-ts/ember'
import type { VideoEffect } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { fakeAudio, FakeCall, fakeVideo, memoryMeeting, nameOf } from './meeting-fakes.ts'

const call = new FakeCall()
call.publish('video', fakeVideo('Ana'))
call.publish('audio', fakeAudio())
call.join()
call.addPeer('ben', { colour: '#581c87' })
call.addPeer('chi', { colour: '#14532d' })
const meeting = memoryMeeting()
const blur: VideoEffect = {
  start: async (_camera, level) => ({
    track: fakeVideo(`Ana, ${level} blur`, '#334155'),
    stop: () => undefined,
  }),
}
// The choice of the last call on this device: the strong blur.
const store = {
  getItem: () => JSON.stringify({ effect: 'strong' }),
  setItem: () => undefined,
}

export const story = { name: 'Inlay/Meeting/Call, background blur' }

export const template = <template>
  <Surface
    @title="Ana blurs her background. The More menu, her tile menu and the camera menu have the choice."
  >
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
