// The meeting components with the livery of a host (DEC-9): French texts, a green accent, a
// small radius and a serif font. No Inlay brand shows.
import { MeetingPanel, MeetingPrejoin } from '@inlay-ts/ember'
import type { MeetingTexts } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { FakeDevices, memoryMeeting } from './meeting-fakes.ts'

const devices = new FakeDevices()
const join = () => undefined
const meeting = memoryMeeting()
meeting.say({ id: 'm1', user: 'ben', name: 'Ben Okafor', text: 'Bonjour.', at: 1 })

const texts: Partial<MeetingTexts> = {
  prejoinTitle: 'Vérifiez votre caméra et votre micro',
  yourName: 'Votre nom',
  camera: 'Caméra',
  microphone: 'Micro',
  mute: 'Couper le micro',
  cameraOff: 'Couper la caméra',
  join: 'Rejoindre',
  panel: 'Panneau de la réunion',
  chat: 'Discussion',
  hands: 'Mains levées',
  reactions: 'Réactions',
  agenda: 'Ordre du jour',
  chatLog: 'Messages',
  message: 'Message',
  send: 'Envoyer',
}

export const story = {
  name: 'Inlay/Meeting/Livery of a host',
  play: async () => {
    await devices.answered
    await new Promise(resolve => setTimeout(resolve, 0))
  },
}

export const template = <template>
  <Surface
    @title="The pre-join check and the panel with the texts, colour, radius and font of a host."
  >
    <div
      style="display: grid; gap: 1rem; --inlay-meeting-accent: rgb(10, 80, 40); --inlay-meeting-accent-foreground: rgb(255, 255, 255); --inlay-meeting-radius: 2px; --inlay-meeting-font: Georgia, serif"
    >
      <MeetingPrejoin @devices={{devices}} @name="Ana Lima" @texts={{texts}} @onJoin={{join}} />
      <MeetingPanel @meeting={{meeting}} @user="ana" @name="Ana Lima" @texts={{texts}} />
    </div>
  </Surface>
</template>
