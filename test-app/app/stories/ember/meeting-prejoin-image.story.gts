// The check with images of the host app in the background choice: the preview has the image of the
// last visit. The engine is a fake that gives a new picture; the real one is `@inlay-ts/effects`.
import { MeetingPrejoin } from '@inlay-ts/ember'
import type { BackgroundImage, VideoEffect } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { FakeDevices, fakeVideo } from './meeting-fakes.ts'

const devices = new FakeDevices()
const images: readonly BackgroundImage[] = [
  { id: 'office', label: 'Office', url: 'office.jpg' },
  { id: 'beach', label: 'Beach', url: 'beach.jpg' },
]
const effect: VideoEffect = {
  start: async () => ({ track: fakeVideo('Ana, office', '#7c2d12'), stop: () => undefined }),
}
const store = {
  getItem: () => JSON.stringify({ effect: 'image:office' }),
  setItem: () => undefined,
}
const join = () => undefined

export const story = {
  name: 'Inlay/Meeting/Pre-join check, background image',
  // The fake devices answer after the first render.
  play: async () => {
    await devices.answered
    await new Promise(resolve => setTimeout(resolve, 0))
  },
}

export const template = <template>
  <Surface @title="Ana chooses an image before she joins. The call starts with it.">
    <MeetingPrejoin
      @devices={{devices}}
      @name="Ana Lima"
      @onJoin={{join}}
      @videoEffect={{effect}}
      @backgrounds={{images}}
      @store={{store}}
    />
  </Surface>
</template>
