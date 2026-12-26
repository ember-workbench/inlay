// "Talk" on the setup page (ADR 0012), with fakes: the buttons under the page stand for the
// person who talks, the fake server stands for the setup agent, and the fake speaker reads each
// reply for 1.5 s. No microphone, no model and no network.
import { on } from '@ember/modifier'
import { fn } from '@ember/helper'
import { MeetingSetup, RemoteSetupAgent, SetupDraft } from '@inlay-ts/ember'
import { fakeAgentServer, pause, SETUP_LIBRARY } from './setup-fakes.ts'
import {
  ensureFakeVoice,
  FAKE_VOICE_ENGINE,
  FakeSpeaker,
  say,
  silentDevices,
  VOICE_LINES,
  voiceAgentReply,
} from './voice-fakes.ts'

ensureFakeVoice()

const draft = new SetupDraft({ zone: 'America/New_York' })
const agent = new RemoteSetupAgent({
  url: 'https://agent.example',
  library: SETUP_LIBRARY,
  today: '2026-12-19',
  zone: 'America/New_York',
  fetch: fakeAgentServer(voiceAgentReply, pause(1800)).fetch,
})
const speaker = new FakeSpeaker(1500)
// Two voices, so the voice menu shows: the voice of the server, and the browser.
const speakers = [
  { label: 'Natural (this site)', speaker, audio: 'host' as const },
  { label: 'Browser', speaker: new FakeSpeaker(1500) },
]
const transcription = { engine: FAKE_VOICE_ENGINE }
const sayLine = (text: string) => void say(text, 60)

export const story = { name: 'Inlay/Meeting/Setup, talk to the agent' }

export const template = <template>
  <MeetingSetup
    @draft={{draft}}
    @agent={{agent}}
    @library={{SETUP_LIBRARY}}
    @hostName="Ana Lima"
    @appearance="dark"
    @transcription={{transcription}}
    @devices={{silentDevices}}
    @speakers={{speakers}}
  />
  <div
    aria-label="The person who talks (a fake)"
    role="group"
    style="position: fixed; left: 12px; bottom: 12px; display: flex; gap: 8px; z-index: 10"
  >
    {{#each VOICE_LINES as |line index|}}
      <button
        type="button"
        data-test-fake-say={{index}}
        style="min-height: 32px; padding: 0 10px; font-size: 12px"
        {{on "click" (fn sayLine line)}}
      >Say line {{index}}</button>
    {{/each}}
  </div>
</template>
