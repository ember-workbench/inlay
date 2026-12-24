// "Open the room" when the relay fails one time: the page says so, and the next click opens the
// room. The meeting is in memory; the first new document fails.
import { MeetingSetup } from '@inlay-ts/ember'
import { memoryMeeting } from './meeting-fakes.ts'
import { designSetup, SETUP_LIBRARY } from './setup-fakes.ts'

const { draft, agent } = designSetup('acme')
const meeting = memoryMeeting()
let fails = 1
const createDocument = (kind: string) =>
  fails-- > 0 ? Promise.reject(new Error('The relay is down.')) : Promise.resolve(`new-${kind}`)

export const story = { name: 'Inlay/Meeting/Setup, the room opens at the second try' }

export const template = <template>
  <MeetingSetup
    @draft={{draft}}
    @agent={{agent}}
    @library={{SETUP_LIBRARY}}
    @meeting={{meeting}}
    @user="ana"
    @createDocument={{createDocument}}
    @hostName="Ana Lima"
  />
</template>
