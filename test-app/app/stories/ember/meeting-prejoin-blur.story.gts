// The check with the background choice: the preview has the light blur of the last visit. The
// engine is a fake that gives a new picture; the real one is `@inlay-ts/effects` (ADR 0014).
import { MeetingPrejoin } from '@inlay-ts/ember'
import type { VideoEffect } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { FakeDevices, fakeVideo } from './meeting-fakes.ts'

const devices = new FakeDevices()
const blur: VideoEffect = {
  start: async (_camera, level) => ({
    track: fakeVideo(`Ana, ${level} blur`, '#334155'),
    stop: () => undefined,
  }),
}
const store = {
  getItem: () => JSON.stringify({ effect: 'light' }),
  setItem: () => undefined,
}
const join = () => undefined

export const story = {
  name: 'Inlay/Meeting/Pre-join check, background blur',
  // The fake devices answer after the first render.
  play: async () => {
    await devices.answered
    await new Promise(resolve => setTimeout(resolve, 0))
  },
}

export const template = <template>
  <Surface @title="Ana chooses a blur before she joins. The call starts with it.">
    <MeetingPrejoin
      @devices={{devices}}
      @name="Ana Lima"
      @onJoin={{join}}
      @videoEffect={{blur}}
      @store={{store}}
    />
  </Surface>
</template>
