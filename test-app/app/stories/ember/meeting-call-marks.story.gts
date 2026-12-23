// The marks of a tile: a host, a person who speaks, a muted microphone, a poor connection and a
// link that reconnects. The media is fake (NFR-B1).
import { MeetingCall } from '@inlay-ts/ember'
import type { LevelMeter } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { fakeAudio, FakeCall, fakeVideo, memoryMeeting, nameOf } from './meeting-fakes.ts'

const call = new FakeCall()
call.publish('video', fakeVideo('Ana'))
call.publish('audio', fakeAudio())
call.join()
call.addPeer('ben', { colour: '#581c87' })
call.addPeer('chi', { camera: false })
call.addPeer('dan', { colour: '#14532d' })
call.addPeer('eve', { colour: '#7c2d12' })
call.setLink('eve', 'disconnected')
const meeting = memoryMeeting()

const audioOf = (peer: string) =>
  call.remoteTracks.find(entry => entry.peer === peer && entry.kind === 'audio')?.track
// Chi has the microphone off.
const chi = audioOf('chi')
if (chi) chi.enabled = false
// Ben speaks: the meter of his microphone is loud. Each other meter is silent.
const ben = audioOf('ben')
const meterOf = (track: unknown): LevelMeter => ({
  read: () => (track === ben ? 0.6 : 0),
  stop: () => undefined,
})
const qualityOf = (id: string) => (id === 'dan' ? ('poor' as const) : undefined)

export const story = { name: 'Inlay/Meeting/Call, tile marks' }

export const template = <template>
  <Surface
    @title="Ana is the host. Ben speaks. Chi is muted. Dan has a poor connection. Eve reconnects."
  >
    <MeetingCall
      @call={{call}}
      @name="Ana Lima"
      @nameOf={{nameOf}}
      @meeting={{meeting}}
      @user="ana"
      @meterOf={{meterOf}}
      @qualityOf={{qualityOf}}
    />
  </Surface>
</template>
