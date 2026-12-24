// A call in a narrow column: one large tile and a strip of small tiles. The media is fake
// (NFR-B1).
import { MeetingCall } from '@inlay-ts/ember'
import type { LevelMeter } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { fakeAudio, FakeCall, fakeVideo, memoryMeeting, nameOf } from './meeting-fakes.ts'

const call = new FakeCall()
call.publish('video', fakeVideo('Ana'))
call.publish('audio', fakeAudio())
call.join()
call.addPeer('ben', { colour: '#581c87' })
call.addPeer('chi', { colour: '#14532d' })
call.addPeer('dan', { colour: '#7c2d12' })
const meeting = memoryMeeting()
const audioOf = (peer: string) =>
  call.remoteTracks.find(entry => entry.peer === peer && entry.kind === 'audio')?.track
const chi = audioOf('chi')
if (chi) chi.enabled = false
// Ben speaks, so Ben has the large tile.
const ben = audioOf('ben')
const meterOf = (track: unknown): LevelMeter => ({
  read: () => (track === ben ? 0.6 : 0),
  stop: () => undefined,
})

export const story = { name: 'Inlay/Meeting/Call, narrow column' }

export const template = <template>
  <Surface @title="The call in a column of 400 px. Ben speaks. Chi is muted.">
    <div style="width: 400px">
      <MeetingCall
        @call={{call}}
        @name="Ana Lima"
        @nameOf={{nameOf}}
        @meeting={{meeting}}
        @user="ana"
        @meterOf={{meterOf}}
      />
    </div>
  </Surface>
</template>
