// The meeting panel of `<MeetingPanel>` as one Switchyard statechart: the tab, the problem of the
// chat draft, and follow. The component does the work of each emit. Each state value and each
// event method has a JSDoc line.
import { Machine, State, region, transition } from '@switchyard-ts/core'

/** The tab of the panel. */
export class Tab extends State {
  declare private readonly brand: never
  /** The chat of the meeting. */
  static Chat = Tab.of('chat')
  /** The raised hands, in order. */
  static Hands = Tab.of('hands')
  /** The reactions. */
  static Reactions = Tab.of('reactions')
  /** The agenda, with its times. */
  static Agenda = Tab.of('agenda')
  /** The documents of the meeting. */
  static Documents = Tab.of('documents')
  /** The transcript. */
  static Transcript = Tab.of('transcript')
}

/** The names of the tabs. */
export type PanelTab = 'chat' | 'hands' | 'reactions' | 'agenda' | 'documents' | 'transcript'

const TABS: Record<PanelTab, Tab> = {
  chat: Tab.Chat,
  hands: Tab.Hands,
  reactions: Tab.Reactions,
  agenda: Tab.Agenda,
  documents: Tab.Documents,
  transcript: Tab.Transcript,
}
const ALL_TABS = Object.values(TABS)

/** The chat draft. */
export class Draft extends State {
  declare private readonly brand: never
  /** The draft has no problem to show. */
  static Ok = Draft.of('ok')
  /** The draft is empty or too long. The field says so. */
  static Problem = Draft.of('problem')
}

/** Follow the presenter. */
export class Follow extends State {
  declare private readonly brand: never
  /** The person does not follow. */
  static Off = Follow.of('off')
  /** The workspace opens each document that a host presents. */
  static On = Follow.of('on')
}

/** The meeting panel. It emits `openPresented`. */
export class PanelMachine extends Machine<{ tab: Tab; draft: Draft; following: Follow }> {
  @region(Tab) declare tab: Tab
  @region(Draft) declare draft: Draft
  @region(Follow) declare following: Follow

  /** The name of the tab that shows. */
  get tabName(): PanelTab {
    const names = Object.keys(TABS) as PanelTab[]
    return names.find(name => this.matches(TABS[name])) ?? 'chat'
  }

  /** The person opens the chat. */
  @transition({ from: ALL_TABS, to: Tab.Chat })
  showChat() {}

  /** The person opens the hands. */
  @transition({ from: ALL_TABS, to: Tab.Hands })
  showHands() {}

  /** The person opens the reactions. */
  @transition({ from: ALL_TABS, to: Tab.Reactions })
  showReactions() {}

  /** The person opens the agenda. */
  @transition({ from: ALL_TABS, to: Tab.Agenda })
  showAgenda() {}

  /** The person opens the documents. */
  @transition({ from: ALL_TABS, to: Tab.Documents })
  showDocuments() {}

  /** The person opens the transcript. */
  @transition({ from: ALL_TABS, to: Tab.Transcript })
  showTranscript() {}

  /** Opens the tab `tab`: it sends the event of that tab. */
  showTab(tab: PanelTab): void {
    const events: Record<PanelTab, () => void> = {
      chat: () => this.showChat(),
      hands: () => this.showHands(),
      reactions: () => this.showReactions(),
      agenda: () => this.showAgenda(),
      documents: () => this.showDocuments(),
      transcript: () => this.showTranscript(),
    }
    events[tab]()
  }

  /** The person sent an empty or a long message. */
  @transition({ from: [Draft.Ok, Draft.Problem], to: Draft.Problem })
  draftRejected() {}

  /** The person changed the draft, so the problem goes. */
  @transition({ from: Draft.Problem, to: Draft.Ok })
  draftChanged() {}

  /** The person follows the presenter: the workspace opens the presented document. */
  @transition({ from: Follow.Off, to: Follow.On })
  follow() {
    this.emit(this.openPresented)
  }

  /** The person stops to follow. */
  @transition({ from: Follow.On, to: Follow.Off })
  unfollow() {}

  // ------------------------------------------------------------------ emitted events

  openPresented() {}
}
