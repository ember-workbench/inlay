// The meeting setup page with the setup agent that calls a model (ADR 0011), on a fake server:
// a message gives the meeting of the design, and "use the livery of throughline.run" gives the
// livery of that site. No model and no network.
import { MeetingSetup, RemoteSetupAgent, SetupDraft } from '@inlay-ts/ember'
import { demoAgentReply, fakeAgentServer, pause, SETUP_LIBRARY } from './setup-fakes.ts'

const draft = new SetupDraft({ zone: 'America/New_York' })
const agent = new RemoteSetupAgent({
  url: 'https://agent.example',
  library: SETUP_LIBRARY,
  today: '2026-12-17',
  zone: 'America/New_York',
  fetch: fakeAgentServer(demoAgentReply, pause(1800)).fetch,
})

export const story = { name: 'Inlay/Meeting/Setup, with a model agent' }

export const template = <template>
  <MeetingSetup @draft={{draft}} @agent={{agent}} @library={{SETUP_LIBRARY}} @hostName="Ana Lima" />
</template>
