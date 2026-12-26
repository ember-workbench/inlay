// The setup page of the meet page. The meet page makes a new interview (`newInterview`) each
// time it shows the setup page, so each visit has a new agent and a new draft. A message from the
// start screen goes to the agent before the setup page shows.
//
// With the build variable `VITE_MEET_AGENT` (the address of the setup agent server,
// `meet-agent/`), the agent calls a model through that server (ADR 0011), and continues with the
// scripted agent when the server fails. Without it, the scripted agent calls no model and needs no
// network: the guide, the stories and the tests use it.
import {
  browserSpeaker,
  ensureBrowserTranscriber,
  MeetingSetup,
  RemoteSetupAgent,
  ScriptedSetupAgent,
  serverSpeaker,
  SetupDraft,
} from '@inlay-ts/ember'
import type { MeetingDevices, MeetingPreset, SetupAgent, SetupSpeaker } from '@inlay-ts/ember'
import { meetSpeakUrl } from './meet-transcription.ts'
import type { TranscriptionConfig } from '@inlay-ts/core'
import type { TOC } from '@ember/component/template-only'

/** The address of the setup agent server, or undefined. */
export function meetAgentUrl(
  env: Record<string, unknown> = import.meta.env as Record<string, unknown>,
): string | undefined {
  const value = env['VITE_MEET_AGENT']
  return typeof value === 'string' && /^https?:\/\//.test(value.trim()) ? value.trim() : undefined
}

/** The agent and the draft of one visit to the setup page. */
export interface MeetInterview {
  agent: SetupAgent
  draft: SetupDraft
}

/**
 * A new agent and a new draft. With `message`, the agent reads it first. Call it in an action,
 * not while the page renders: the answer changes the transcript of the agent. The agent of the
 * server streams its reply on the setup page, so this does not wait for it.
 */
export async function newInterview(message = '', url = meetAgentUrl()): Promise<MeetInterview> {
  // The meet page has no library of documents, so the agent makes new documents only.
  const draft = new SetupDraft()
  if (url) {
    const agent = new RemoteSetupAgent({ url })
    if (message.trim() !== '') void agent.answer(message, draft)
    return { agent, draft }
  }
  const agent = new ScriptedSetupAgent()
  if (message.trim() !== '') await agent.answer(message, draft)
  return { agent, draft }
}

// "Talk" on the setup page (ADR 0012) uses the engines of the transcript of the call, and the
// speech recognition of the browser is one of them.
ensureBrowserTranscriber()

/**
 * The voices of the replies: the voice model of the transcript server first, with the speech of
 * the browser when the server fails. Without a server, the default voice of the browser.
 */
function meetSpeakers(url = meetSpeakUrl(import.meta.env as Record<string, unknown>)) {
  if (!url) return undefined
  const browser = browserSpeaker()
  const natural: SetupSpeaker = serverSpeaker({
    url,
    voice: 'af_heart',
    // A little faster than normal: the natural speed of the voice sounds slow in a reply.
    speed: 1.1,
    fallback: browser,
  })
  return [
    { label: 'Natural (this site)', speaker: natural, audio: 'host' as const },
    ...(browser ? [{ label: 'Browser', speaker: browser }] : []),
  ]
}
const SPEAKERS = meetSpeakers()

export const MeetSetup = <template>
  <MeetingSetup
    class='meet-setup-page'
    @agent={{@interview.agent}}
    @draft={{@interview.draft}}
    @appearance='auto'
    @level={{1}}
    @hostName='You'
    @maxDocuments={{@maxDocuments}}
    @documentsNote='The first one opens when the call starts'
    @onOpenRoom={{@onOpenRoom}}
    @transcription={{@transcription}}
    @devices={{@devices}}
    @speakers={{SPEAKERS}}
    @microphoneId={{@microphoneId}}
    @onChooseMicrophone={{@onChooseMicrophone}}
    @onBack={{@onBack}}
  >
    <:brand>{{yield to='brand'}}</:brand>
    <:end>{{yield to='end'}}</:end>
  </MeetingSetup>
</template> satisfies TOC<{
  Args: {
    /** The agent and the draft of this visit. */
    interview: MeetInterview
    /** The most documents that the room keeps. */
    maxDocuments: number
    /** Called after "Open the room", with the preset. */
    onOpenRoom: (preset: MeetingPreset) => void
    /** The engines of the transcript, for "Talk". */
    transcription?: readonly TranscriptionConfig[] | undefined
    /** The microphone that "Talk" opens first: the one of the start screen. */
    microphoneId?: string | undefined
    /** Called when the host chooses another microphone in "Talk". */
    onChooseMicrophone?: ((id: string) => void) | undefined
    /** The microphone, for "Talk". */
    devices?: MeetingDevices | undefined
    /** Called by Back: the meet page goes back to its start screen. */
    onBack: () => void
  }
  Blocks: {
    /** The brand of the meet page, at the start of the bar of the setup page. */
    brand: []
    /** The controls of the meet page at the end of that bar. */
    end: []
  }
}>
