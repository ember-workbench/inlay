// The setup page of the meet page, with the interview of the scripted agent. The meet page makes
// this component each time it shows the setup page, so each visit has a new agent: the interview
// starts again at the first question. The agent calls no model and needs no network.
import Component from '@glimmer/component'
import { MeetingSetup, ScriptedSetupAgent } from '@inlay-ts/ember'
import type { MeetingPreset } from '@inlay-ts/ember'

interface MeetSetupSignature {
  Args: {
    /** The most documents that the room keeps. */
    maxDocuments: number
    /** Called after "Open the room", with the preset. */
    onOpenRoom: (preset: MeetingPreset) => void
  }
}

export class MeetSetup extends Component<MeetSetupSignature> {
  /** The meet page has no library of documents, so the agent makes new documents only. */
  readonly agent = new ScriptedSetupAgent()

  <template>
    <MeetingSetup
      @agent={{this.agent}}
      @level={{2}}
      @hostName='You'
      @maxDocuments={{@maxDocuments}}
      @onOpenRoom={{@onOpenRoom}}
    />
  </template>
}
