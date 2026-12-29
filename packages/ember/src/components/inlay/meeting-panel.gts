import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { isDestroying, registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { follow } from '../../attach.ts'
import { guidFor } from '@ember/object/internals'
import { htmlSafe } from '@ember/template'
import type Owner from '@ember/owner'
import {
  Button,
  Checkbox,
  DropdownMenu,
  Icon,
  Input,
  Label,
  Tabs,
  Toggle,
} from '@ember-joinery/ember'
import type { IconNode } from '@ember-joinery/ember'
import { CHAT_LIMIT, linkParts, parseLinkPreview, REACTION_MS, REACTIONS } from '@inlay-ts/core'
import type {
  AgendaItem,
  ChatMessage,
  LinkPreview,
  Meeting,
  MeetingDocument,
  RaisedHand,
  ReactionId,
  TranscriptLine,
  TextPart,
} from '@inlay-ts/core'
import { fillText, meetingTexts, REACTION_SYMBOLS } from '../../meeting.ts'
import type { Unfurl } from '../../unfurl.ts'
import type { MeetingTexts, TranscriberState } from '../../meeting.ts'
import { ARROW_UP, MORE_VERTICAL, PLUS } from '../../meeting-icons.ts'
import { Draft, PanelMachine } from '../../panel-machine.ts'

export interface MeetingPanelSignature {
  Args: {
    /** The meeting: `openDoc(handle, 'meeting')` of `@inlay-ts/core`. */
    meeting: Meeting
    /** The id of the user. */
    user: string
    /** The name of the user, as the chat, the hands and the reactions show it. */
    name: string
    /** The clock. `Date.now` without it. */
    now?: (() => number) | undefined
    /** Makes the id of a new message or agenda item. `crypto.randomUUID` without it. */
    newId?: (() => string) | undefined
    /** The texts of the host. Each text that it does not give is the default text. */
    texts?: Partial<MeetingTexts> | undefined
    /** The origin of each write, for example the undo scope of the person. */
    origin?: unknown
    /**
     * Opens a document of the meeting beside the call (WI-B4). The host app shows it. The panel
     * calls it for the open button. Without it, the panel has no open button.
     */
    onOpenDocument?: ((document: MeetingDocument) => void) | undefined
    /**
     * True: each open button is disabled. A host app that shows the presented document to each
     * person (a stage) sets it while a different person presents.
     */
    openDisabled?: boolean | undefined
    /**
     * The present button calls this, and the host app decides: it can ask a question first, and
     * it writes the presentation. Without it, the panel writes the presentation of the user.
     */
    onPresent?: ((document: MeetingDocument) => void) | undefined
    /**
     * The tab at the start: `chat` (the default), `hands`, `reactions`, `agenda`, `documents` or
     * `transcript`. When the value changes, the panel shows the new tab.
     */
    tab?: string | undefined
    /** Called when the person opens a tab, so the host app can open the panel on it again. */
    onTab?: ((tab: string) => void) | undefined
    /** False: the host app has its own Hand control, and the Hands tab is the list only. */
    handControl?: boolean | undefined
    /**
     * The tabs of the panel, in order. All six without it. A host that has the hand and the
     * reactions in its own controls can leave the `reactions` tab out.
     */
    tabs?: readonly MeetingPanelTab[] | undefined
    /**
     * Gets the transcript as text, one line for each sentence, when the user copies it. Without
     * it, the panel writes the text to the clipboard.
     */
    onCopyTranscript?: ((text: string) => void) | undefined
    /** The state of the transcriber of the user, from `<MeetingCall @onTranscriber>`. */
    transcriber?: TranscriberState | undefined
    /**
     * Gets the preview of a link of the chat, for example `remoteUnfurl` with the address of a
     * server. With it, a message has a card below it for its first link. The panel checks each
     * reply with `parseLinkPreview`. Without it, a link has no card.
     */
    unfurl?: Unfurl | undefined
  }
  Blocks: {
    /** A control of the host app at the end of the row of tabs, for example one that closes the panel. */
    tabsEnd: []
  }
  Element: HTMLElement
}

/** A tab of the panel. */
export type MeetingPanelTab = 'chat' | 'hands' | 'reactions' | 'agenda' | 'documents' | 'transcript'
type Tab = MeetingPanelTab

/** The card of a message about a document: who started it, when, and the button that opens it. */
interface MessageCard {
  name: string
  before: string
  after: string
  document: MeetingDocument | undefined
  openLabel: string
}

const TIME = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })

const TABS: readonly Tab[] = ['chat', 'hands', 'reactions', 'agenda', 'documents', 'transcript']
const isTab = (value: string): value is Tab => (TABS as readonly string[]).includes(value)

/** Hidden on the screen, read by a screen reader. */
const VISUALLY_HIDDEN = htmlSafe(
  'position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; ' +
    'clip: rect(0 0 0 0); white-space: nowrap; border: 0',
)

// The panel is a column. When the host gives it a height, the open tab takes the free height, so
// the message field of the chat is at the end of the panel.
/** The hand of the Raise hand control. */
const HAND: IconNode = [
  ['path', { d: 'M18 11V6a2 2 0 0 0-4 0' }],
  ['path', { d: 'M14 10V4a2 2 0 0 0-4 0v2' }],
  ['path', { d: 'M10 10.5V6a2 2 0 0 0-4 0v8' }],
  [
    'path',
    {
      d: 'M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.3l-3.6-3.6a2 2 0 0 1 2.8-2.8L7 15',
    },
  ],
]

const STYLE = htmlSafe(
  'position: relative; display: flex; flex-direction: column; gap: 0.75rem; min-width: 0; ' +
    'min-height: 0; padding: var(--inlay-meeting-padding, 0.75rem); ' +
    'max-width: 100%; box-sizing: border-box; overflow-wrap: anywhere; ' +
    'font-family: var(--inlay-meeting-font, inherit); ' +
    'background: var(--inlay-meeting-background, var(--background)); ' +
    'color: var(--inlay-meeting-foreground, var(--foreground)); ' +
    'border-radius: var(--inlay-meeting-radius, var(--radius))',
)
const TABS_STYLE = htmlSafe(
  'display: flex; flex-direction: column; gap: 0.75rem; flex: 1; min-height: 0',
)
/** The tabs are a row with a line under the open tab. Each tab has the width of its name. */
const TAB_ROW_STYLE = htmlSafe(
  'display: flex; align-items: center; border-bottom: 1px solid var(--border)',
)
// A narrow panel wraps the tabs to a second row: a tab never covers the next one.
const TAB_LIST_STYLE = htmlSafe(
  'display: flex; flex-wrap: wrap; flex: 1; min-width: 0; height: auto; gap: 0; padding: 0',
)
// Joinery gives a tab that is not open 60% of the text colour. On the background of a livery
// that can be under 4.5:1, so each tab has 78% of the text colour of the livery.
const TAB_STYLE = htmlSafe(
  'flex: 1 1 auto; height: 3rem; padding-inline: 0.5rem; font-size: 0.875rem; ' +
    'white-space: nowrap; ' +
    'color: color-mix(in srgb, var(--inlay-meeting-foreground, var(--foreground)) 78%, ' +
    'var(--inlay-meeting-background, var(--background)))',
)
/** The open tab: a column that takes the free height of the panel. */
const CONTENT_STYLE = htmlSafe(
  'display: flex; flex-direction: column; gap: 0.75rem; flex: 1; min-height: 0',
)
// A scroll that comes to the end of a part does not move the page behind the panel.
const SCROLL = 'min-height: 0; overflow: auto; overscroll-behavior: contain'
/** The part of a tab that scrolls: the messages of the chat and the lines of the transcript. */
const SCROLL_STYLE = htmlSafe(`flex: 1; ${SCROLL}`)
const MESSAGES_STYLE = htmlSafe('display: grid; gap: 1rem; margin: 0; padding: 0; list-style: none')
const MESSAGE_STYLE = htmlSafe('display: grid; gap: 0.125rem')
const NAME_STYLE = htmlSafe(
  'font-size: 0.8125rem; font-weight: 700; color: var(--muted-foreground)',
)
const OWN_NAME_STYLE = htmlSafe(
  'font-size: 0.8125rem; font-weight: 700; color: var(--inlay-meeting-accent, var(--primary))',
)
const TEXT_STYLE = htmlSafe(
  'white-space: pre-wrap; overflow-wrap: anywhere; font-size: 0.9375rem; line-height: 1.4',
)
const LINK_STYLE = htmlSafe(
  'color: var(--inlay-meeting-accent, var(--primary)); text-decoration: underline; ' +
    'text-underline-offset: 2px',
)
// The card of a link: the picture, then the site, the title and the description.
const CARD_STYLE = htmlSafe(
  'display: grid; justify-items: start; gap: 0.5rem; padding: 0.75rem 0.875rem; ' +
    'border: 1px solid var(--border); border-radius: 0.75rem; background: var(--card)',
)
const CARD_HEAD_STYLE = htmlSafe('font-size: 0.8125rem; color: var(--muted-foreground)')
const CARD_TEXT_STYLE = htmlSafe('overflow-wrap: anywhere; font-size: 0.9375rem; font-weight: 600')
const CARD_OPEN_STYLE = htmlSafe(
  'height: auto; padding: 0; font-size: 0.875rem; font-weight: 600; ' +
    'color: var(--inlay-meeting-accent, var(--primary))',
)
const PREVIEW_STYLE = htmlSafe(
  'display: flex; flex-direction: column; width: 100%; max-width: 24rem; box-sizing: border-box; ' +
    'margin-top: 0.375rem; overflow: hidden; ' +
    'border: 1px solid var(--border); border-radius: 0.625rem; background: var(--card); ' +
    'color: var(--foreground); text-decoration: none',
)
const PREVIEW_IMAGE_STYLE = htmlSafe(
  'display: block; width: 100%; aspect-ratio: 1200 / 630; object-fit: cover; ' +
    'border-bottom: 1px solid var(--border)',
)
const PREVIEW_BODY_STYLE = htmlSafe(
  'display: flex; flex-direction: column; gap: 0.125rem; padding: 0.625rem 0.75rem',
)
const PREVIEW_SITE_STYLE = htmlSafe('font-size: 0.75rem; color: var(--muted-foreground)')
const PREVIEW_TITLE_STYLE = htmlSafe('font-size: 0.9375rem; font-weight: 700; line-height: 1.3')
const PREVIEW_TEXT_STYLE = htmlSafe(
  'display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; ' +
    'font-size: 0.8125rem; line-height: 1.4; color: var(--muted-foreground)',
)
const COMPOSER_FIELD_STYLE = htmlSafe(
  'flex: 1; min-width: 0; height: 2.75rem; font-size: 0.9375rem',
)
const SEND_STYLE = htmlSafe(
  'flex: none; width: 2.75rem; height: 2.75rem; padding: 0; ' +
    'background: var(--inlay-meeting-accent, var(--primary)); ' +
    'color: var(--inlay-meeting-accent-foreground, var(--primary-foreground)); ' +
    'border-radius: var(--inlay-meeting-radius, var(--radius))',
)

/** The controls of the transcript have the height of the composer of the chat. */
const TRANSCRIPT_CONTROL_STYLE = htmlSafe('flex: 1; min-width: 0; height: 2.75rem')
/** The dot of the switch while the meeting records: the colour of an alert, as a record light. */
const RECORD_DOT_STYLE = htmlSafe(
  'width: 0.625rem; height: 0.625rem; border-radius: 50%; ' + 'background: var(--destructive)',
)
/** The text that the engine hears now: the look of a line, but quiet, because it can change. */
const HEARING_STYLE = htmlSafe(
  'display: flex; flex-direction: column; gap: 0.125rem; margin: 0; color: var(--muted-foreground); font-style: italic',
)
const PROBLEM_STYLE = htmlSafe('margin: 0; font-size: 0.875rem; color: var(--destructive)')
/** The notice of the transcript: a dot in the accent colour, and a quiet text. */
const NOTICE_STYLE = htmlSafe(
  'display: flex; align-items: center; gap: 0.5rem; margin: 0; ' +
    'font-size: 0.8125rem; font-weight: 700; color: var(--muted-foreground)',
)
const NOTICE_DOT_STYLE = htmlSafe(
  'width: 0.5rem; height: 0.5rem; border-radius: 50%; ' +
    'background: var(--inlay-meeting-accent, var(--primary))',
)

/** The list of a tab. It scrolls in a low panel, so the controls of the tab stay in view. The
 * padding is the room of the focus ring of a button in it. */
const LIST_STYLE = htmlSafe(
  'display: grid; align-content: start; gap: 0.375rem; flex: 0 1 auto; margin: -3px; ' +
    `padding: 3px; list-style: none; ${SCROLL}`,
)
const EMPTY_STYLE = htmlSafe('margin: 0; color: var(--muted-foreground)')
/** A line in the colours of the livery. */
const LINE =
  'color-mix(in srgb, var(--inlay-meeting-foreground, var(--foreground)) 22%, ' +
  'var(--inlay-meeting-background, var(--background)))'
// A row of the agenda has the title and the time, from edge to edge. The next item has a surface.
const ROW =
  'position: relative; display: flex; align-items: center; gap: 0.875rem; min-height: 3.5rem; ' +
  `box-sizing: border-box; padding: 0.5rem 0.75rem; border-bottom: 1px solid ${LINE}; `
const ROW_STYLE = htmlSafe(ROW)
const CURRENT_ROW = htmlSafe(
  `${ROW}background: color-mix(in srgb, var(--inlay-meeting-foreground, var(--foreground)) 7%, ` +
    'transparent)',
)
const DONE_ROW = htmlSafe(
  ROW +
    'color: color-mix(in srgb, var(--inlay-meeting-foreground, var(--foreground)) 78%, var(--inlay-meeting-background, var(--background)))',
)
/** Soft text in the colours of the livery. */
const SUMMARY_STYLE = htmlSafe(
  'margin: 0; font-size: 0.875rem; color: color-mix(in srgb, ' +
    'var(--inlay-meeting-foreground, var(--foreground)) 78%, ' +
    'var(--inlay-meeting-background, var(--background)))',
)
const BOTTOM_FORM_STYLE = htmlSafe('display: grid; gap: 0.5rem; margin-top: auto')
const TITLE_STYLE = htmlSafe('flex: 1; min-width: 0; font-weight: 400')
const CURRENT_TITLE = htmlSafe('flex: 1; min-width: 0; font-weight: 500')
const DONE_TITLE = TITLE_STYLE
/** The time of a row, or the mark of the current item in its place. */
const TIME_STYLE = htmlSafe('flex: none; font-size: 0.875rem; white-space: nowrap')
// The actions of a row show when the pointer or the focus is on the row, over the time. A device
// with no pointer has them in a menu.
const AGENDA_CSS =
  '[data-inlay-agenda-actions]{position:absolute;inset-inline-end:0.375rem;display:flex;gap:2px;' +
  'padding:2px;border-radius:0.5rem;background:var(--inlay-meeting-background,var(--background));' +
  `box-shadow:0 0 0 1px ${LINE};opacity:0}` +
  '[data-inlay-agenda-row]:hover [data-inlay-agenda-actions],' +
  '[data-inlay-agenda-actions]:focus-within{opacity:1}' +
  '[data-inlay-agenda-menu]{display:none}' +
  '@media (hover:none){[data-inlay-agenda-actions]{display:none}' +
  '[data-inlay-agenda-menu]{display:inline-flex}}'
const EMPTY_FILL_STYLE = htmlSafe('flex: 1; margin: 0; color: var(--muted-foreground)')

/**
 * The side panel of a meeting (WI-B2): the chat, the raised hands, the reactions, the agenda,
 * the documents (WI-B4) and the transcript (WI-B15), in six tabs. Each part is records of the
 * meeting document, so each person sees the same panel. A message is text only: each web
 * address in it is a link, and with `@unfurl` the first link has a preview card. A live region
 * says each new message and each new hand of an other person, on each tab (FR-B5). A reaction
 * shows for 10 seconds.
 *
 * A host or a co-host turns the transcript on. While it is on, a notice shows on each tab, and
 * the live region says each change of the switch. `<MeetingCall>` writes the lines.
 *
 * A person can present an open document. The panel marks the presented document and says who
 * presents. The host app shows the presented document to the other people.
 *
 * The livery is the livery of `<MeetingPrejoin>`.
 */
export default class MeetingPanel extends Component<MeetingPanelSignature> {
  readonly id = guidFor(this)

  /** Changes at each change of the meeting, so the getters read it again. */
  @tracked private changes = 0
  /** The statechart of the panel: the tab and the draft (panel-machine.ts). */
  readonly m = new PanelMachine()
  /** Changes with each transition of the machine, so the getters re-render. */
  @tracked private machineChanges = 0
  /** The count of transitions. A plain field: the listener writes the tracked one, and reads none. */
  #transitions = 0
  @tracked draft = ''
  @tracked itemDraft = ''
  @tracked announcement = ''
  #seenMessages: Set<string>
  /** The last presentation that the panel saw, as `user document at`. */
  #seenPresentation: string | undefined
  #seenHands: Set<string>
  #seenTranscribing: boolean
  #timers = new Set<ReturnType<typeof setTimeout>>()

  constructor(owner: Owner, args: MeetingPanelSignature['Args']) {
    super(owner, args)
    const m = this.m
    m.start()
    if (args.tab !== undefined && isTab(args.tab)) m.showTab(args.tab)
    m.subscribe(() => (this.machineChanges = ++this.#transitions))
    this.#seenMessages = new Set(args.meeting.messages().map(message => message.id))
    this.#seenHands = new Set(args.meeting.hands().map(hand => hand.user))
    this.#seenPresentation = presentationKey(args.meeting)
    this.#seenTranscribing = args.meeting.transcribing()
    registerDestructor(
      this,
      args.meeting.onChange(() => {
        this.changes++
        this.#announce()
        this.#announcePresenter()
        this.#scheduleExpiry()
      }),
    )
    registerDestructor(this, () => {
      for (const timer of this.#timers) clearTimeout(timer)
    })
    this.#scheduleExpiry()
  }

  get texts(): MeetingTexts {
    return meetingTexts(this.args.texts)
  }

  get now(): number {
    return (this.args.now ?? Date.now)()
  }

  /** The preview of each address so far. null: the preview did not come yet, or the page has none. */
  readonly #previews = new Map<string, LinkPreview | null>()
  /** Changes when a preview comes, so the messages read the previews again. */
  @tracked private previewChanges = 0

  /**
   * The preview of `url`, or undefined. The first call for an address asks the host for it; the
   * card shows when it comes. A page with no preview, and a request that fails, show no card.
   */
  #previewOf(url: string | undefined): LinkPreview | undefined {
    const unfurl = this.args.unfurl
    if (!unfurl || url === undefined) return undefined
    if (!this.#previews.has(url)) {
      this.#previews.set(url, null)
      void Promise.resolve()
        .then(() => unfurl(url))
        .then(
          reply => {
            const preview = parseLinkPreview(reply)
            if (!preview || isDestroying(this)) return
            this.#previews.set(url, preview)
            this.previewChanges++
          },
          () => undefined,
        )
    }
    return this.#previews.get(url) ?? undefined
  }

  get messages(): (ChatMessage & {
    mine: boolean
    parts: TextPart[]
    preview: LinkPreview | undefined
    card: MessageCard | undefined
  })[] {
    void this.changes
    void this.previewChanges
    const { meeting, user } = this.args
    const own = this.texts.ownMessageName
    return meeting.messages().map(message => {
      const mine = message.user === user
      const parts = linkParts(message.text)
      // One card for a message: the card of its first link.
      const preview = this.#previewOf(parts.find(part => part.url !== undefined)?.url)
      return {
        ...message,
        mine,
        name: mine && own ? own : message.name,
        parts,
        preview,
        card: this.#cardOf(message, mine && own ? own : message.name),
      }
    })
  }

  /** The card of a message about a document. A closed document has no kind and no open button. */
  #cardOf({ at, document: id }: ChatMessage, name: string): MessageCard | undefined {
    if (id === undefined) return undefined
    const { texts } = this
    const document = this.args.meeting.documents().find(found => found.id === id)
    const kind = document?.kind ?? 'document'
    const [before = '', after = ''] = texts.documentStarted
      .replace('{kind}', () => kind)
      .split('{name}')
    return {
      name,
      before,
      // A number of a peer can be out of the range of a date, and `format` then throws.
      after: Number.isNaN(new Date(at).getTime()) ? after : `${after} · ${TIME.format(at)}`,
      document,
      openLabel: fillText(texts.openMessageDocument, { kind }),
    }
  }

  /** The tabs that the panel shows. */
  get tabs(): { id: Tab; label: string; count: string | undefined }[] {
    const texts = this.texts
    const hands = this.hands.length
    // The documents tab says how many documents are open.
    void this.changes
    const documents = this.args.meeting.documents().length
    return (this.args.tabs ?? TABS).map(id => ({
      id,
      // The hands tab says how many hands are up.
      label: id === 'hands' && hands > 0 ? `${texts.hands} ${hands}` : texts[id],
      // The count is decoration: the name of the tab stays "Documents" for a screen reader.
      count:
        id === 'documents' && documents > 0
          ? fillText(texts.documentsCount, { count: String(documents) })
          : undefined,
    }))
  }

  get transcribing(): boolean {
    void this.changes
    return this.args.meeting.transcribing()
  }

  /** The lines, with the name that the chat gives to the user. */
  get lines(): (TranscriptLine & { mine: boolean })[] {
    void this.changes
    const { meeting, user } = this.args
    const own = this.texts.ownMessageName
    return meeting.transcript().map(line => {
      const mine = line.user === user
      return { ...line, mine, name: mine && own ? own : line.name }
    })
  }

  /** A host or a co-host has the switch of the transcript. */
  /** The text that the engine of the user hears now, while the transcript is on. */
  get hearing(): string | undefined {
    return this.transcribing ? this.args.transcriber?.hearing : undefined
  }

  /** True when the transcript is on and the words of the user do not go into it. */
  get transcriptFailed(): boolean {
    return this.transcribing && this.args.transcriber?.failed === true
  }

  get ownName(): string {
    return this.texts.ownMessageName || this.args.name
  }

  get canSetTranscript(): boolean {
    void this.changes
    return this.args.meeting.isHost(this.args.user)
  }

  get hands(): RaisedHand[] {
    void this.changes
    return this.args.meeting.hands()
  }

  get handRaised(): boolean {
    return this.hands.some(hand => hand.user === this.args.user)
  }

  get reactionButtons() {
    const texts = this.texts
    return REACTIONS.map(reaction => ({
      id: reaction,
      label: texts[reaction],
      symbol: REACTION_SYMBOLS[reaction],
    }))
  }

  get reactions() {
    void this.changes
    const texts = this.texts
    return this.args.meeting.reactions(this.now).map(reaction => ({
      user: reaction.user,
      symbol: REACTION_SYMBOLS[reaction.reaction],
      label: fillText(texts.reactionBy, {
        name: reaction.name,
        reaction: texts[reaction.reaction],
      }),
    }))
  }

  get agenda() {
    void this.changes
    const texts = this.texts
    const items = this.args.meeting.agendaItems()
    const current = items.find(item => !item.done)?.id
    return items.map((item: AgendaItem, index) => ({
      ...item,
      current: item.id === current,
      rowStyle: item.id === current ? CURRENT_ROW : item.done ? DONE_ROW : ROW_STYLE,
      titleStyle: item.id === current ? CURRENT_TITLE : item.done ? DONE_TITLE : TITLE_STYLE,
      minutesLabel:
        item.minutes === undefined
          ? undefined
          : fillText(texts.itemMinutes, { minutes: String(item.minutes) }),
      inputId: `${this.id}-item-${item.id}`,
      removeLabel: fillText(texts.removeItem, { title: item.title }),
      menuLabel: fillText(texts.itemMenu, { title: item.title }),
      upLabel: fillText(texts.moveUp, { title: item.title }),
      downLabel: fillText(texts.moveDown, { title: item.title }),
      first: index === 0,
      last: index === items.length - 1,
      before: items[index - 1]?.id,
      after: items[index + 1]?.id,
    }))
  }

  /** False when the host app has the Hand control in its bar: the tab is then the list only. */
  get hasHandControl(): boolean {
    return this.args.handControl !== false
  }

  /** For example `4 items · 45 min`, or undefined when no item has minutes. */
  get agendaSummary(): string | undefined {
    void this.changes
    const items = this.args.meeting.agendaItems()
    if (!items.some(item => item.minutes !== undefined)) return undefined
    const minutes = items.reduce((sum, item) => sum + (item.minutes ?? 0), 0)
    return fillText(this.texts.agendaSummary, {
      count: String(items.length),
      minutes: String(minutes),
    })
  }

  get documents() {
    void this.changes
    const texts = this.texts
    const presentation = this.args.meeting.presentation()
    return this.args.meeting.documents().map(document => ({
      document,
      openLabel: fillText(texts.openDocument, { title: document.title }),
      presentLabel: fillText(texts.presentDocument, { title: document.title }),
      presenting: presentation?.document === document.id,
    }))
  }

  get canOpen(): boolean {
    return this.args.onOpenDocument !== undefined
  }

  /** The tab that shows. */
  get tab(): Tab {
    void this.machineChanges
    return this.m.tabName
  }

  /** The draft is empty or too long, and the person tried to send it. */
  get draftProblem(): boolean {
    void this.machineChanges
    return this.m.matches(Draft.Problem)
  }

  get draftProblemId(): string | undefined {
    return this.draftProblem ? `${this.id}-draft-problem` : undefined
  }

  fieldId = (field: string) => `${this.id}-${field}`

  #newId(): string {
    return (this.args.newId ?? (() => crypto.randomUUID()))()
  }

  /** Says each new message and each new hand of an other person in the live region. */
  #announce() {
    const { meeting } = this.args
    const texts = this.texts
    const message = this.#newMessage()
    const hand = this.#newHand()
    let said = hand ?? message
    // Each person must know that the meeting writes the words down, so this has priority.
    const transcribing = meeting.transcribing()
    if (transcribing !== this.#seenTranscribing) {
      this.#seenTranscribing = transcribing
      said = transcribing ? texts.transcriptOn : texts.transcriptOff
    }
    if (said !== undefined) this.announcement = said
  }

  /** The text of the last new message of an other person, or undefined. */
  #newMessage(): string | undefined {
    const { meeting, user } = this.args
    let said: string | undefined
    for (const message of meeting.messages()) {
      if (this.#seenMessages.has(message.id)) continue
      this.#seenMessages.add(message.id)
      if (message.user !== user) {
        said = fillText(this.texts.newMessage, { name: message.name, text: message.text })
      }
    }
    return said
  }

  /** The text of the last new hand of an other person, or undefined. */
  #newHand(): string | undefined {
    const { meeting, user } = this.args
    let said: string | undefined
    const hands = meeting.hands()
    for (const hand of hands) {
      if (this.#seenHands.has(hand.user)) continue
      if (hand.user !== user) said = fillText(this.texts.handRaised, { name: hand.name })
    }
    this.#seenHands = new Set(hands.map(hand => hand.user))
    return said
  }

  /**
   * Says a new presentation of an other person in the live region. A host app that says it
   * itself gives an empty `presenting` text.
   */
  #announcePresenter() {
    const { meeting, user } = this.args
    const key = presentationKey(meeting)
    if (key === this.#seenPresentation) return
    this.#seenPresentation = key
    const presentation = meeting.presentation()
    if (!presentation || presentation.user === user || this.texts.presenting === '') return
    const title = meeting.documents().find(open => open.id === presentation.document)?.title
    this.announcement = fillText(this.texts.presenting, {
      name: presentation.name,
      title: title ?? '',
    })
  }

  /** Reads the reactions again when the first one that shows ends. */
  #scheduleExpiry() {
    const now = this.now
    const ends = this.args.meeting
      .reactions(now)
      .map(reaction => reaction.at + REACTION_MS - now)
      .filter(wait => wait > 0)
    if (ends.length === 0) return
    this.#later(Math.min(...ends), () => this.changes++)
  }

  #later(wait: number, run: () => void) {
    const timer = setTimeout(() => {
      this.#timers.delete(timer)
      run()
    }, wait)
    this.#timers.add(timer)
  }

  chooseTab = (value: string) => {
    if (!isTab(value)) return
    this.m.showTab(value)
    this.args.onTab?.(value)
  }

  /** The host app changed `@tab`, for example after Back. */
  followTab = (value: string | undefined) => {
    if (value === undefined || !isTab(value)) return
    // The machine reads its state and then changes it, and a modifier does not permit that.
    void Promise.resolve().then(() => {
      if (!isDestroying(this) && value !== this.m.tabName) this.m.showTab(value)
    })
  }

  setDraft = (value: string) => {
    this.draft = value
    if (this.m.can.draftChanged) this.m.draftChanged()
  }

  send = (event: Event) => {
    event.preventDefault()
    const text = this.draft
    if (text.trim() === '' || text.length > CHAT_LIMIT) {
      this.m.draftRejected()
      return
    }
    this.args.meeting.say(
      { id: this.#newId(), user: this.args.user, name: this.args.name, text, at: this.now },
      this.args.origin,
    )
    this.draft = ''
  }

  setTranscribing = (on: boolean) => {
    this.args.meeting.setTranscribing(this.args.user, on, this.args.origin)
  }

  copyTranscript = () => {
    const lines = this.args.meeting.transcript()
    const text = lines.map(line => `${line.name}: ${line.text}`).join('\n')
    if (this.args.onCopyTranscript) this.args.onCopyTranscript(text)
    else void navigator.clipboard.writeText(text)
  }

  setHand = (raised: boolean) => {
    const { meeting, user, name, origin } = this.args
    if (raised) meeting.raiseHand({ user, name, at: this.now }, origin)
    else meeting.lowerHand(user, origin)
  }

  react = (reaction: ReactionId) => {
    const { meeting, user, name, origin } = this.args
    const at = this.now
    meeting.react({ user, name, reaction, at }, origin)
    // The user clears the own reaction when it ends, if no newer reaction replaced it.
    this.#later(REACTION_MS, () => {
      if (meeting.reactions(at).some(shown => shown.user === user && shown.at === at)) {
        meeting.clearReaction(user, origin)
      }
    })
  }

  setItemDraft = (value: string) => (this.itemDraft = value)

  addItem = (event: Event) => {
    event.preventDefault()
    const title = this.itemDraft.trim()
    if (title === '') return
    this.args.meeting.addAgendaItem({ id: this.#newId(), title }, {}, this.args.origin)
    this.itemDraft = ''
  }

  setDone = (id: string, checked: boolean | 'indeterminate') => {
    this.args.meeting.setAgendaDone(id, checked === true, this.args.origin)
  }

  moveBefore = (id: string, before: string | undefined) => {
    if (before !== undefined) this.args.meeting.moveAgendaItem(id, { before }, this.args.origin)
  }

  moveAfter = (id: string, after: string | undefined) => {
    if (after !== undefined) this.args.meeting.moveAgendaItem(id, { after }, this.args.origin)
  }

  removeItem = (id: string) => this.args.meeting.removeAgendaItem(id, this.args.origin)

  openDocument = (document: MeetingDocument) => this.args.onOpenDocument?.(document)

  present = (document: MeetingDocument) => {
    const { meeting, user, name, origin, onPresent } = this.args
    if (onPresent) return onPresent(document)
    meeting.present({ user, name, document: document.id, at: this.now }, origin)
  }

  <template>
    <section
      data-test-inlay-meeting-panel
      data-state={{this.tab}}
      aria-label={{this.texts.panel}}
      style={{STYLE}}
      {{follow @tab this.followTab}}
      ...attributes
    >
      <style>{{AGENDA_CSS}}</style>
      <p data-test-inlay-meeting-announce role='status' style={{VISUALLY_HIDDEN}}>
        {{this.announcement}}
      </p>
      {{#if this.transcribing}}
        <p data-test-inlay-meeting-transcript-notice style={{NOTICE_STYLE}}>
          <span aria-hidden='true' style={{NOTICE_DOT_STYLE}}></span>
          {{this.texts.transcriptOn}}
        </p>
      {{/if}}
      <Tabs @value={{this.tab}} @onValueChange={{this.chooseTab}} style={{TABS_STYLE}} as |t|>
        <div style={{TAB_ROW_STYLE}}>
          <t.List @variant='line' style={{TAB_LIST_STYLE}}>
            {{#each this.tabs key='id' as |tab|}}
              <t.Trigger style={{TAB_STYLE}} @value={{tab.id}}>{{tab.label}}{{#if tab.count}}<span
                    aria-hidden='true'
                  >&nbsp;{{tab.count}}</span>{{/if}}</t.Trigger>
            {{/each}}
          </t.List>
          {{yield to='tabsEnd'}}
        </div>

        <t.Content @value='chat' style={{CONTENT_STYLE}}>
          {{#if this.messages.length}}
            <div role='log' aria-label={{this.texts.chatLog}} style={{SCROLL_STYLE}} tabindex='0'>
              <ol style={{MESSAGES_STYLE}}>
                {{#each this.messages key='id' as |message|}}
                  <li
                    data-test-inlay-meeting-chat-message
                    data-mine={{if message.mine 'true' 'false'}}
                    style={{MESSAGE_STYLE}}
                  >
                    {{#if message.card}}
                      <div style={{CARD_STYLE}}>
                        <span style={{CARD_HEAD_STYLE}}>{{message.card.before}}<span
                            data-test-inlay-meeting-chat-name
                          >{{message.card.name}}</span>{{message.card.after}}</span>
                        <span
                          data-test-inlay-meeting-chat-text
                          style={{CARD_TEXT_STYLE}}
                        >{{message.text}}</span>
                        {{#if this.canOpen}}
                          {{#if message.card.document}}
                            <Button
                              @variant='link'
                              data-test-inlay-meeting-chat-document
                              style={{CARD_OPEN_STYLE}}
                              disabled={{@openDisabled}}
                              {{on 'click' (fn this.openDocument message.card.document)}}
                            >{{message.card.openLabel}}</Button>
                          {{/if}}
                        {{/if}}
                      </div>
                    {{else}}
                      <span
                        data-test-inlay-meeting-chat-name
                        style={{if message.mine OWN_NAME_STYLE NAME_STYLE}}
                      >{{message.name}}</span>
                      <span data-test-inlay-meeting-chat-text style={{TEXT_STYLE}}>
                        {{~#each message.parts as |part|~}}
                          {{~#if part.url~}}
                            <a
                              data-test-inlay-meeting-chat-link
                              href={{part.url}}
                              target='_blank'
                              rel='noopener noreferrer'
                              style={{LINK_STYLE}}
                            >{{part.text}}</a>
                          {{~else~}}
                            {{part.text}}
                          {{~/if~}}
                        {{~/each~}}
                      </span>
                      {{#if message.preview}}
                        <a
                          data-test-inlay-meeting-chat-preview
                          href={{message.preview.url}}
                          target='_blank'
                          rel='noopener noreferrer'
                          style={{PREVIEW_STYLE}}
                        >
                          {{#if message.preview.image}}
                            <img
                              src={{message.preview.image}}
                              alt=''
                              loading='lazy'
                              referrerpolicy='no-referrer'
                              style={{PREVIEW_IMAGE_STYLE}}
                            />
                          {{/if}}
                          <span style={{PREVIEW_BODY_STYLE}}>
                            <span
                              data-test-inlay-meeting-chat-preview-site
                              style={{PREVIEW_SITE_STYLE}}
                            >{{message.preview.site}}</span>
                            <span
                              data-test-inlay-meeting-chat-preview-title
                              style={{PREVIEW_TITLE_STYLE}}
                            >{{message.preview.title}}</span>
                            {{#if message.preview.description}}
                              <span
                                style={{PREVIEW_TEXT_STYLE}}
                              >{{message.preview.description}}</span>
                            {{/if}}
                          </span>
                        </a>
                      {{/if}}
                    {{/if}}
                  </li>
                {{/each}}
              </ol>
            </div>
          {{else}}
            <p
              data-test-inlay-meeting-empty
              style={{EMPTY_FILL_STYLE}}
            >{{this.texts.noMessages}}</p>
          {{/if}}
          <form style='display: grid; gap: 0.375rem' {{on 'submit' this.send}}>
            <Label
              for={{this.fieldId 'message'}}
              style={{VISUALLY_HIDDEN}}
            >{{this.texts.message}}</Label>
            <div style='display: flex; gap: 0.5rem'>
              <Input
                id={{this.fieldId 'message'}}
                data-test-inlay-meeting-chat-input
                style={{COMPOSER_FIELD_STYLE}}
                autocomplete='off'
                placeholder={{this.texts.writeMessage}}
                aria-invalid={{if this.draftProblem 'true'}}
                aria-describedby={{this.draftProblemId}}
                @value={{this.draft}}
                @onValueChange={{this.setDraft}}
              />
              <Button
                type='submit'
                @size='icon'
                aria-label={{this.texts.send}}
                title={{this.texts.send}}
                data-test-inlay-meeting-chat-send
                style={{SEND_STYLE}}
              >
                <Icon @icon={{ARROW_UP}} @size={{20}} />
              </Button>
            </div>
            {{#if this.draftProblem}}
              <p
                id={{this.draftProblemId}}
                data-test-inlay-meeting-chat-problem
                style='margin: 0; font-size: 0.875rem; color: var(--destructive)'
              >
                {{this.texts.messageProblem}}
              </p>
            {{/if}}
          </form>
        </t.Content>

        <t.Content @value='hands' style={{CONTENT_STYLE}}>
          {{#if this.hasHandControl}}
            <div>
              <Toggle
                @variant='outline'
                @pressed={{this.handRaised}}
                @onPressedChange={{this.setHand}}
                data-test-inlay-meeting-raise-hand
              >
                <Icon @icon={{HAND}} @size={{16}} />
                {{this.texts.raiseHand}}
              </Toggle>
            </div>
          {{/if}}
          {{#if this.hands.length}}
            <ol aria-label={{this.texts.handsList}} style={{LIST_STYLE}} tabindex='0'>
              {{#each this.hands key='user' as |hand|}}
                <li data-test-inlay-meeting-hand>{{hand.name}}</li>
              {{/each}}
            </ol>
          {{else}}
            <p data-test-inlay-meeting-empty style={{EMPTY_STYLE}}>{{this.texts.noHands}}</p>
          {{/if}}
        </t.Content>

        <t.Content @value='reactions' style={{CONTENT_STYLE}}>
          <div style='display: flex; flex-wrap: wrap; gap: 0.375rem'>
            {{#each this.reactionButtons key='id' as |reaction|}}
              <Button
                @variant='outline'
                @size='icon'
                aria-label={{reaction.label}}
                title={{reaction.label}}
                data-test-inlay-meeting-react
                {{on 'click' (fn this.react reaction.id)}}
              >
                <span aria-hidden='true'>{{reaction.symbol}}</span>
              </Button>
            {{/each}}
          </div>
          {{#if this.reactions.length}}
            <ul aria-label={{this.texts.reactionsList}} style={{LIST_STYLE}} tabindex='0'>
              {{#each this.reactions key='user' as |reaction|}}
                <li data-test-inlay-meeting-reaction aria-label={{reaction.label}}>
                  <span aria-hidden='true'>{{reaction.symbol}} {{reaction.label}}</span>
                </li>
              {{/each}}
            </ul>
          {{else}}
            <p data-test-inlay-meeting-empty style={{EMPTY_STYLE}}>{{this.texts.noReactions}}</p>
          {{/if}}
        </t.Content>

        <t.Content @value='agenda' style={{CONTENT_STYLE}}>
          {{#if this.agendaSummary}}
            <p data-test-inlay-meeting-agenda-summary style={{SUMMARY_STYLE}}>
              {{this.agendaSummary}}
            </p>
          {{/if}}
          {{#if this.agenda.length}}
            <ol aria-label={{this.texts.agendaList}} style={{LIST_STYLE}}>
              {{#each this.agenda key='id' as |item|}}
                <li
                  data-test-inlay-meeting-agenda-item
                  data-done={{if item.done 'true' 'false'}}
                  data-current={{if item.current 'true' 'false'}}
                  data-inlay-agenda-row
                  style={{item.rowStyle}}
                >
                  <Checkbox
                    id={{item.inputId}}
                    @checked={{item.done}}
                    @onCheckedChange={{fn this.setDone item.id}}
                  />
                  <Label
                    for={{item.inputId}}
                    data-test-inlay-meeting-agenda-title
                    style={{item.titleStyle}}
                  >{{item.title}}</Label>
                  {{#if item.current}}
                    <span data-test-inlay-meeting-agenda-current style={{TIME_STYLE}}>
                      {{this.texts.current}}
                    </span>
                  {{/if}}
                  {{#if item.minutesLabel}}
                    <span
                      data-test-inlay-meeting-agenda-minutes
                      style={{TIME_STYLE}}
                    >{{item.minutesLabel}}</span>
                  {{/if}}
                  <DropdownMenu @placement='bottom-end' as |m|>
                    <Button
                      @variant='ghost'
                      @size='icon'
                      aria-label={{item.menuLabel}}
                      data-inlay-agenda-menu
                      data-test-inlay-meeting-agenda-menu
                      {{m.trigger}}
                    >
                      <Icon @icon={{MORE_VERTICAL}} @size={{20}} />
                    </Button>
                    <m.Content data-inlay-meeting-menu='choices'>
                      <m.Item
                        @disabled={{item.first}}
                        @onSelect={{fn this.moveBefore item.id item.before}}
                      >{{item.upLabel}}</m.Item>
                      <m.Item
                        @disabled={{item.last}}
                        @onSelect={{fn this.moveAfter item.id item.after}}
                      >{{item.downLabel}}</m.Item>
                      <m.Item @onSelect={{fn this.removeItem item.id}}>{{item.removeLabel}}</m.Item>
                    </m.Content>
                  </DropdownMenu>
                  <span data-inlay-agenda-actions>
                    <Button
                      @variant='ghost'
                      @size='icon-sm'
                      aria-label={{item.upLabel}}
                      disabled={{item.first}}
                      {{on 'click' (fn this.moveBefore item.id item.before)}}
                    ><span aria-hidden='true'>↑</span></Button>
                    <Button
                      @variant='ghost'
                      @size='icon-sm'
                      aria-label={{item.downLabel}}
                      disabled={{item.last}}
                      {{on 'click' (fn this.moveAfter item.id item.after)}}
                    ><span aria-hidden='true'>↓</span></Button>
                    <Button
                      @variant='ghost'
                      @size='icon-sm'
                      aria-label={{item.removeLabel}}
                      {{on 'click' (fn this.removeItem item.id)}}
                    ><span aria-hidden='true'>×</span></Button>
                  </span>
                </li>
              {{/each}}
            </ol>
          {{else}}
            <p data-test-inlay-meeting-empty style={{EMPTY_STYLE}}>{{this.texts.noAgenda}}</p>
          {{/if}}
          {{! The form is at the bottom of the panel, under the items. }}
          <form style={{BOTTOM_FORM_STYLE}} {{on 'submit' this.addItem}}>
            <Label
              for={{this.fieldId 'item'}}
              style={{VISUALLY_HIDDEN}}
            >{{this.texts.newItem}}</Label>
            <div style='display: flex; gap: 0.5rem'>
              <Input
                id={{this.fieldId 'item'}}
                data-test-inlay-meeting-agenda-input
                style={{COMPOSER_FIELD_STYLE}}
                autocomplete='off'
                placeholder={{this.texts.newItemHint}}
                @value={{this.itemDraft}}
                @onValueChange={{this.setItemDraft}}
              />
              <Button
                type='submit'
                @size='icon'
                aria-label={{this.texts.addItem}}
                title={{this.texts.addItem}}
                data-test-inlay-meeting-agenda-add
                style={{SEND_STYLE}}
              >
                <Icon @icon={{PLUS}} @size={{18}} />
              </Button>
            </div>
          </form>
        </t.Content>

        <t.Content @value='documents' style={{CONTENT_STYLE}}>
          {{#if this.documents.length}}
            <ul aria-label={{this.texts.documentsList}} style={{LIST_STYLE}}>
              {{#each this.documents key='document.id' as |item|}}
                <li
                  data-test-inlay-meeting-document
                  data-presenting={{if item.presenting 'true' 'false'}}
                  style='display: flex; align-items: center; gap: 0.5rem'
                >
                  <span data-test-inlay-meeting-document-title style='flex: 1; min-width: 0'>
                    {{item.document.title}}
                  </span>
                  {{#if this.canOpen}}
                    <Button
                      @variant='outline'
                      @size='sm'
                      aria-label={{item.openLabel}}
                      disabled={{@openDisabled}}
                      {{on 'click' (fn this.openDocument item.document)}}
                    >{{this.texts.open}}</Button>
                  {{/if}}
                  <Button
                    @variant='outline'
                    @size='sm'
                    aria-label={{item.presentLabel}}
                    disabled={{item.presenting}}
                    {{on 'click' (fn this.present item.document)}}
                  >{{this.texts.present}}</Button>
                </li>
              {{/each}}
            </ul>
          {{else}}
            <p data-test-inlay-meeting-empty style={{EMPTY_STYLE}}>{{this.texts.noDocuments}}</p>
          {{/if}}
        </t.Content>

        <t.Content @value='transcript' style={{CONTENT_STYLE}}>
          {{#if this.lines.length}}
            <div
              role='log'
              aria-label={{this.texts.transcriptLog}}
              style={{SCROLL_STYLE}}
              tabindex='0'
            >
              <ol style={{MESSAGES_STYLE}}>
                {{#each this.lines key='id' as |line|}}
                  <li
                    data-test-inlay-meeting-transcript-line
                    data-mine={{if line.mine 'true' 'false'}}
                    style={{MESSAGE_STYLE}}
                  >
                    <span
                      data-test-inlay-meeting-transcript-name
                      style={{if line.mine OWN_NAME_STYLE NAME_STYLE}}
                    >{{line.name}}</span>
                    <span
                      data-test-inlay-meeting-transcript-text
                      style={{TEXT_STYLE}}
                    >{{line.text}}</span>
                  </li>
                {{/each}}
              </ol>
            </div>
          {{else if this.hearing}}
            <span style='flex: 1'></span>
          {{else}}
            <p
              data-test-inlay-meeting-empty
              style={{EMPTY_FILL_STYLE}}
            >{{this.texts.noTranscript}}</p>
          {{/if}}
          {{#if this.hearing}}
            <p data-test-inlay-meeting-transcript-hearing style={{HEARING_STYLE}}>
              <span style={{OWN_NAME_STYLE}}>{{this.ownName}}</span>
              <span style={{TEXT_STYLE}}>{{this.hearing}}</span>
            </p>
          {{/if}}
          {{#if this.transcriptFailed}}
            <p
              role='alert'
              data-test-inlay-meeting-transcript-problem
              style={{PROBLEM_STYLE}}
            >{{this.texts.transcriptFailed}}</p>
          {{/if}}
          <div style='display: flex; flex-wrap: wrap; gap: 0.5rem'>
            {{#if this.canSetTranscript}}
              <Toggle
                @variant='outline'
                @pressed={{this.transcribing}}
                @onPressedChange={{this.setTranscribing}}
                style={{TRANSCRIPT_CONTROL_STYLE}}
                data-test-inlay-meeting-transcript-switch
              >
                {{#if this.transcribing}}
                  <span aria-hidden='true' style={{RECORD_DOT_STYLE}}></span>
                  {{this.texts.stopTranscript}}
                {{else}}
                  {{this.texts.writeTranscript}}
                {{/if}}
              </Toggle>
            {{/if}}
            {{#if this.lines.length}}
              <Button
                @variant='outline'
                style={{TRANSCRIPT_CONTROL_STYLE}}
                data-test-inlay-meeting-transcript-copy
                {{on 'click' this.copyTranscript}}
              >{{this.texts.copyTranscript}}</Button>
            {{/if}}
          </div>
        </t.Content>
      </Tabs>
    </section>
  </template>
}

/** The presentation as one string, to see when it changes. */
function presentationKey(meeting: Meeting): string | undefined {
  const presentation = meeting.presentation()
  if (!presentation) return undefined
  return `${presentation.user} ${presentation.document} ${presentation.at}`
}
