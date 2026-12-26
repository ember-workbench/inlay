// "Talk" on the setup page when the browser gives no microphone: the page says why, and the
// person types. No microphone, no model and no network.
import { MeetingSetup, RemoteSetupAgent, SetupDraft } from '@inlay-ts/ember'
import { fakeAgentServer, SETUP_LIBRARY } from './setup-fakes.ts'
import {
  ensureFakeVoice,
  FAKE_VOICE_ENGINE,
  FakeSpeaker,
  refusedDevices,
  voiceAgentReply,
} from './voice-fakes.ts'

ensureFakeVoice()

const draft = new SetupDraft({ zone: 'America/New_York' })
const agent = new RemoteSetupAgent({
  url: 'https://agent.example',
  library: SETUP_LIBRARY,
  today: '2026-12-19',
  zone: 'America/New_York',
  fetch: fakeAgentServer(voiceAgentReply).fetch,
})
const speaker = new FakeSpeaker(1500)
const transcription = { engine: FAKE_VOICE_ENGINE }

export const story = { name: 'Inlay/Meeting/Setup, talk with no microphone' }

export const template = <template>
  <MeetingSetup
    @draft={{draft}}
    @agent={{agent}}
    @library={{SETUP_LIBRARY}}
    @hostName="Ana Lima"
    @appearance="dark"
    @transcription={{transcription}}
    @devices={{refusedDevices}}
    @speaker={{speaker}}
  />
</template>
