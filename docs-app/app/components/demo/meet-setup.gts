// The setup page of the meet page, with the interview of the scripted agent. The meet page makes
// a new interview (`newInterview`) each time it shows the setup page, so each visit has a new
// agent and a new draft. A message from the start screen goes to the agent before the setup page
// shows. The agent calls no model and needs no network.
import { MeetingSetup, ScriptedSetupAgent, SetupDraft } from '@inlay-ts/ember'
import type { MeetingPreset } from '@inlay-ts/ember'
import type { TOC } from '@ember/component/template-only'

/** The agent and the draft of one visit to the setup page. */
export interface MeetInterview {
  agent: ScriptedSetupAgent
  draft: SetupDraft
}

/**
 * A new agent and a new draft. With `message`, the agent reads it first. Call it in an action,
 * not while the page renders: the answer changes the transcript of the agent.
 */
export async function newInterview(message = ''): Promise<MeetInterview> {
  // The meet page has no library of documents, so the agent makes new documents only.
  const interview = { agent: new ScriptedSetupAgent(), draft: new SetupDraft() }
  if (message.trim() !== '') await interview.agent.answer(message, interview.draft)
  return interview
}

export const MeetSetup = <template>
  <MeetingSetup
    @agent={{@interview.agent}}
    @draft={{@interview.draft}}
    @appearance='auto'
    @level={{2}}
    @hostName='You'
    @maxDocuments={{@maxDocuments}}
    @onOpenRoom={{@onOpenRoom}}
  />
</template> satisfies TOC<{
  Args: {
    /** The agent and the draft of this visit. */
    interview: MeetInterview
    /** The most documents that the room keeps. */
    maxDocuments: number
    /** Called after "Open the room", with the preset. */
    onOpenRoom: (preset: MeetingPreset) => void
  }
}>
