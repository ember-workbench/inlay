// The room that a guest opens, in the Acme Legal livery: the meeting that the setup page wrote
// (the title, the time, the agenda with minutes and the documents), with four people in the call.
// The first agenda item is done. The clock is 10:13 in New York. The media is fake (NFR-B1).
import { htmlSafe } from '@ember/template'
import {
  ACME_LEGAL_LIVERY,
  liveryStyle,
  MeetingCall,
  MeetingHeader,
  MeetingPanel,
  openRoom,
} from '@inlay-ts/ember'
import { fakeAudio, FakeCall, FakeDevices, memoryMeeting } from './meeting-fakes.ts'
import { designSetup } from './setup-fakes.ts'

const livery = ACME_LEGAL_LIVERY
const { draft } = designSetup('acme')
const meeting = memoryMeeting()
const preset = draft.preset()
let next = 0
// Each document has an id, so the writes of `openRoom` are done when it returns.
void openRoom(
  meeting,
  {
    ...preset,
    documents: preset.documents.map(document => ({
      ...document,
      doc: document.doc ?? 'board-denver',
    })),
  },
  {
    host: 'ana',
    newId: () => `r${++next}`,
    createDocument: () => Promise.resolve('board-denver'),
  },
)
meeting.setAgendaDone(meeting.agendaItems()[0]!.id, true)

const NAMES: Record<string, string> = {
  ben: 'Ben Okafor',
  chidi: 'Chidi Mensah',
  dara: 'Dara Petrov',
}
const nameOf = (peer: string) => NAMES[peer] ?? peer
const call = new FakeCall()
call.publish('audio', fakeAudio())
call.join()
for (const peer of ['ben', 'chidi', 'dara']) call.addPeer(peer, { camera: false })
// Dara has the microphone off.
const daraAudio = call.remoteTracks.find(entry => entry.peer === 'dara' && entry.kind === 'audio')
if (daraAudio) daraAudio.track.enabled = false
const devices = new FakeDevices()
const now = () => Date.parse('2027-01-14T15:13:00Z')

const ROOM = htmlSafe(
  liveryStyle(livery) +
    '; --inlay-meeting-leave: #9b1c1c; --inlay-meeting-leave-foreground: #ffffff' +
    '; width: 1280px; height: 800px; box-sizing: border-box; display: flex; ' +
    'flex-direction: column; background: var(--inlay-meeting-background); ' +
    'color: var(--inlay-meeting-foreground); font-family: var(--inlay-meeting-font); ' +
    'font-size: 15px; line-height: 1.45',
)

export const story = { name: 'Inlay/Meeting/Room, Acme Legal' }

export const template = <template>
  <div data-test-inlay-meeting-room style={{ROOM}}>
    {{! The host app hides the text of the call controls on the screen, except Leave. A screen reader still reads it. }}
    <style>
      [data-test-inlay-meeting-room]
        [data-test-inlay-meeting-control]:not([data-test-inlay-meeting-leave])
        [data-inlay-meeting-control-label] {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
      [data-test-inlay-meeting-room] [data-test-inlay-meeting-control] {
        min-width: 48px;
        height: 48px;
      }
      [data-test-inlay-meeting-room] [data-test-inlay-meeting-leave] {
        padding-inline: 22px;
      }
      [data-test-inlay-meeting-room]
        [data-test-inlay-meeting-leave]
        [data-test-inlay-meeting-control-icon] {
        display: none;
      }
    </style>
    <MeetingHeader @meeting={{meeting}} @livery={{livery}} @now={{now}} />
    <div style="flex: 1; min-height: 0; display: flex">
      <div style="flex: 1; min-width: 0; padding: 20px 24px; overflow: hidden">
        <MeetingCall
          @call={{call}}
          @name="Ana Lima"
          @nameOf={{nameOf}}
          @devices={{devices}}
          @meeting={{meeting}}
          @user="ana"
          @fill={{true}}
        />
      </div>
      <aside
        aria-label="Meeting panel"
        style="width: 360px; flex: 0 0 auto; display: grid; padding: 20px; border-left: 1px solid color-mix(in srgb, var(--inlay-meeting-foreground) 22%, var(--inlay-meeting-background)); overflow: auto"
      >
        <MeetingPanel @meeting={{meeting}} @user="ana" @name="Ana Lima" @tab="agenda" />
      </aside>
    </div>
  </div>
</template>
