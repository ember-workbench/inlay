import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { guidFor } from '@ember/object/internals'
import { htmlSafe } from '@ember/template'
import type Owner from '@ember/owner'
import { Button, Checkbox, Input, Label, Tabs, Toggle } from '@ember-joinery/ember'
import { CHAT_LIMIT, REACTION_MS, REACTIONS } from '@inlay-ts/core'
import type {
  AgendaItem,
  ChatMessage,
  Meeting,
  MeetingDocument,
  RaisedHand,
  ReactionId,
} from '@inlay-ts/core'
import { fillText, meetingTexts, REACTION_SYMBOLS } from '../../meeting.ts'
import type { MeetingTexts } from '../../meeting.ts'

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
     * calls it for the open button, and for each document of the presenter while the user
     * follows. Without it, the panel has no open button and no follow control.
     */
    onOpenDocument?: ((document: MeetingDocument) => void) | undefined
    /** The tab at the start: `chat` (the default), `hands`, `reactions`, `agenda` or `documents`. */
    tab?: string | undefined
  }
  Element: HTMLElement
}

type Tab = 'chat' | 'hands' | 'reactions' | 'agenda' | 'documents'

const TABS: readonly Tab[] = ['chat', 'hands', 'reactions', 'agenda', 'documents']
const isTab = (value: string): value is Tab => (TABS as readonly string[]).includes(value)

/** Hidden on the screen, read by a screen reader. */
const VISUALLY_HIDDEN = htmlSafe(
  'position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; ' +
    'clip: rect(0 0 0 0); white-space: nowrap; border: 0',
)

const STYLE = htmlSafe(
  'position: relative; display: grid; gap: 0.75rem; padding: 0.75rem; min-width: 0; ' +
    'max-width: 100%; box-sizing: border-box; overflow-wrap: anywhere; ' +
    'font-family: var(--inlay-meeting-font, inherit); ' +
    'background: var(--inlay-meeting-background, var(--background)); ' +
    'color: var(--inlay-meeting-foreground, var(--foreground)); ' +
    'border-radius: var(--inlay-meeting-radius, var(--radius))',
)

/** The tabs wrap to a second line on a narrow screen. */
const TAB_LIST_STYLE = htmlSafe('flex-wrap: wrap; height: auto; max-width: 100%')

/** A tab gets the height of its text, so a second line of tabs stays inside the tab list. */
const TAB_STYLE = htmlSafe('flex: 1 1 auto; height: auto')

/** A field in a row with a button: it gets the free width, and shrinks on a narrow screen. */
const FIELD_STYLE = htmlSafe('flex: 1; min-width: 0')

const LIST_STYLE = htmlSafe('display: grid; gap: 0.375rem; margin: 0; padding: 0; list-style: none')
const EMPTY_STYLE = htmlSafe('margin: 0; color: var(--muted-foreground)')
/** A line in the colours of the livery. */
const LINE =
  'color-mix(in srgb, var(--inlay-meeting-foreground, var(--foreground)) 22%, ' +
  'var(--inlay-meeting-background, var(--background)))'
const ROW =
  'display: flex; align-items: center; gap: 0.5rem; padding: 0.5rem 0.5rem 0.5rem 0.75rem; ' +
  'border-radius: var(--inlay-meeting-radius, var(--radius)); '
const ROW_STYLE = htmlSafe(`${ROW}border: 1px solid ${LINE}`)
const CURRENT_ROW = htmlSafe(`${ROW}border: 2px solid var(--inlay-meeting-accent, var(--primary))`)
const DONE_ROW = htmlSafe(
  `${ROW}border: 1px solid ${LINE}; ` +
    'color: color-mix(in srgb, var(--inlay-meeting-foreground, var(--foreground)) 78%, var(--inlay-meeting-background, var(--background)))',
)
/** Soft text in the colours of the livery. */
const SUMMARY_STYLE = htmlSafe(
  'margin: 0; font-size: 0.875rem; color: color-mix(in srgb, ' +
    'var(--inlay-meeting-foreground, var(--foreground)) 78%, ' +
    'var(--inlay-meeting-background, var(--background)))',
)
const TITLE_STYLE = htmlSafe('flex: 1; min-width: 0; font-weight: 400')
const CURRENT_TITLE = htmlSafe('flex: 1; min-width: 0; font-weight: 700')
const DONE_TITLE = htmlSafe(
  'flex: 1; min-width: 0; font-weight: 400; text-decoration: line-through',
)
const CURRENT_STYLE = htmlSafe(
  'padding: 1px 8px; font-size: 0.8125rem; ' +
    'background: var(--inlay-meeting-accent, var(--primary)); ' +
    'color: var(--inlay-meeting-accent-foreground, var(--primary-foreground)); ' +
    'border-radius: var(--inlay-meeting-radius, var(--radius))',
)
const ACCENT_STYLE = htmlSafe(
  'background: var(--inlay-meeting-accent, var(--primary)); ' +
    'color: var(--inlay-meeting-accent-foreground, var(--primary-foreground)); ' +
    'border-radius: var(--inlay-meeting-radius, var(--radius))',
)

/**
 * The side panel of a meeting (WI-B2): the chat, the raised hands, the reactions, the agenda and
 * the documents (WI-B4), in five tabs. Each part is records of the meeting document, so each
 * person sees the same panel. A message is text only. A live region says each new message and each new hand of an
 * other person, on each tab (FR-B5). A reaction shows for 10 seconds.
 *
 * A person can present an open document. Each other person can follow the presenter: the panel
 * then opens each document that the presenter shows.
 *
 * The livery is the livery of `<MeetingPrejoin>`.
 */
export default class MeetingPanel extends Component<MeetingPanelSignature> {
  readonly id = guidFor(this)

  /** Changes at each change of the meeting, so the getters read it again. */
  @tracked private changes = 0
  @tracked tab: Tab = 'chat'
  @tracked draft = ''
  @tracked draftProblem = false
  @tracked itemDraft = ''
  @tracked announcement = ''
  @tracked following = false
  #seenMessages: Set<string>
  /** The last presentation that the panel saw, as `user document at`. */
  #seenPresentation: string | undefined
  #seenHands: Set<string>
  #timers = new Set<ReturnType<typeof setTimeout>>()

  constructor(owner: Owner, args: MeetingPanelSignature['Args']) {
    super(owner, args)
    if (args.tab !== undefined && isTab(args.tab)) this.tab = args.tab
    this.#seenMessages = new Set(args.meeting.messages().map(message => message.id))
    this.#seenHands = new Set(args.meeting.hands().map(hand => hand.user))
    this.#seenPresentation = presentationKey(args.meeting)
    registerDestructor(
      this,
      args.meeting.onChange(() => {
        this.changes++
        this.#announce()
        this.#follow()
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

  get messages(): ChatMessage[] {
    void this.changes
    return this.args.meeting.messages()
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
      upLabel: fillText(texts.moveUp, { title: item.title }),
      downLabel: fillText(texts.moveDown, { title: item.title }),
      first: index === 0,
      last: index === items.length - 1,
      before: items[index - 1]?.id,
      after: items[index + 1]?.id,
    }))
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

  /** The presenter and the document, or undefined when nobody presents. */
  get presentation() {
    void this.changes
    const { meeting, user } = this.args
    const presentation = meeting.presentation()
    if (!presentation) return undefined
    const document = meeting.documents().find(open => open.id === presentation.document)
    const title = document?.title ?? ''
    const mine = presentation.user === user
    return {
      mine,
      text: mine
        ? fillText(this.texts.youPresent, { title })
        : fillText(this.texts.presenting, { name: presentation.name, title }),
    }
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
    const { meeting, user } = this.args
    const texts = this.texts
    let said: string | undefined
    for (const message of meeting.messages()) {
      if (this.#seenMessages.has(message.id)) continue
      this.#seenMessages.add(message.id)
      if (message.user !== user) {
        said = fillText(texts.newMessage, { name: message.name, text: message.text })
      }
    }
    const hands = meeting.hands()
    for (const hand of hands) {
      if (this.#seenHands.has(hand.user)) continue
      if (hand.user !== user) said = fillText(texts.handRaised, { name: hand.name })
    }
    this.#seenHands = new Set(hands.map(hand => hand.user))
    if (said !== undefined) this.announcement = said
  }

  /** Opens the document of a new presentation of an other person, while the user follows. */
  #follow() {
    const { meeting, user } = this.args
    const key = presentationKey(meeting)
    if (key === this.#seenPresentation) return
    this.#seenPresentation = key
    const presentation = meeting.presentation()
    if (!presentation || presentation.user === user) return
    const title = meeting.documents().find(open => open.id === presentation.document)?.title
    this.announcement = fillText(this.texts.presenting, {
      name: presentation.name,
      title: title ?? '',
    })
    if (this.following) this.#openPresented()
  }

  #openPresented() {
    const { meeting, onOpenDocument } = this.args
    const presentation = meeting.presentation()
    const document = meeting.documents().find(open => open.id === presentation?.document)
    if (document && onOpenDocument) onOpenDocument(document)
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
    if (isTab(value)) this.tab = value
  }

  setDraft = (value: string) => {
    this.draft = value
    this.draftProblem = false
  }

  send = (event: Event) => {
    event.preventDefault()
    const text = this.draft
    if (text.trim() === '' || text.length > CHAT_LIMIT) {
      this.draftProblem = true
      return
    }
    this.args.meeting.say(
      { id: this.#newId(), user: this.args.user, name: this.args.name, text, at: this.now },
      this.args.origin,
    )
    this.draft = ''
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
    const { meeting, user, name, origin } = this.args
    meeting.present({ user, name, document: document.id, at: this.now }, origin)
  }

  stopPresenting = () => this.args.meeting.stopPresenting(this.args.user, this.args.origin)

  setFollowing = (following: boolean) => {
    this.following = following
    if (following) this.#openPresented()
  }

  <template>
    <section
      data-test-inlay-meeting-panel
      data-state={{this.tab}}
      aria-label={{this.texts.panel}}
      style={{STYLE}}
      ...attributes
    >
      <p data-test-inlay-meeting-announce role='status' style={{VISUALLY_HIDDEN}}>
        {{this.announcement}}
      </p>
      {{#if this.presentation}}
        <div
          data-test-inlay-meeting-presenter
          style='display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem'
        >
          <p data-test-inlay-meeting-presenter-text style='flex: 1; margin: 0; font-weight: 600'>
            {{this.presentation.text}}
          </p>
          {{#if this.presentation.mine}}
            <Button
              @variant='outline'
              @size='sm'
              data-test-inlay-meeting-stop-presenting
              {{on 'click' this.stopPresenting}}
            >{{this.texts.stopPresenting}}</Button>
          {{else if this.canOpen}}
            <Toggle
              @variant='outline'
              @size='sm'
              @pressed={{this.following}}
              @onPressedChange={{this.setFollowing}}
              data-test-inlay-meeting-follow
            >{{this.texts.follow}}</Toggle>
          {{/if}}
        </div>
      {{/if}}
      <Tabs @value={{this.tab}} @onValueChange={{this.chooseTab}} as |t|>
        <t.List style={{TAB_LIST_STYLE}}>
          <t.Trigger style={{TAB_STYLE}} @value='chat'>{{this.texts.chat}}</t.Trigger>
          <t.Trigger style={{TAB_STYLE}} @value='hands'>{{this.texts.hands}}</t.Trigger>
          <t.Trigger style={{TAB_STYLE}} @value='reactions'>{{this.texts.reactions}}</t.Trigger>
          <t.Trigger style={{TAB_STYLE}} @value='agenda'>{{this.texts.agenda}}</t.Trigger>
          <t.Trigger style={{TAB_STYLE}} @value='documents'>{{this.texts.documents}}</t.Trigger>
        </t.List>

        <t.Content @value='chat' style='display: grid; gap: 0.75rem'>
          {{#if this.messages.length}}
            <div role='log' aria-label={{this.texts.chatLog}}>
              <ol style={{LIST_STYLE}}>
                {{#each this.messages key='id' as |message|}}
                  <li data-test-inlay-meeting-chat-message>
                    <span style='font-weight: 600'>{{message.name}}:</span>
                    <span style='white-space: pre-wrap'>{{message.text}}</span>
                  </li>
                {{/each}}
              </ol>
            </div>
          {{else}}
            <p data-test-inlay-meeting-empty style={{EMPTY_STYLE}}>{{this.texts.noMessages}}</p>
          {{/if}}
          <form style='display: grid; gap: 0.375rem' {{on 'submit' this.send}}>
            <Label for={{this.fieldId 'message'}}>{{this.texts.message}}</Label>
            <div style='display: flex; gap: 0.5rem'>
              <Input
                id={{this.fieldId 'message'}}
                data-test-inlay-meeting-chat-input
                style={{FIELD_STYLE}}
                autocomplete='off'
                aria-invalid={{if this.draftProblem 'true'}}
                aria-describedby={{this.draftProblemId}}
                @value={{this.draft}}
                @onValueChange={{this.setDraft}}
              />
              <Button type='submit' data-test-inlay-meeting-chat-send style={{ACCENT_STYLE}}>
                {{this.texts.send}}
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

        <t.Content @value='hands' style='display: grid; gap: 0.75rem'>
          <div>
            <Toggle
              @variant='outline'
              @pressed={{this.handRaised}}
              @onPressedChange={{this.setHand}}
              data-test-inlay-meeting-raise-hand
            >
              {{this.texts.raiseHand}}
            </Toggle>
          </div>
          {{#if this.hands.length}}
            <ol aria-label={{this.texts.handsList}} style={{LIST_STYLE}}>
              {{#each this.hands key='user' as |hand|}}
                <li data-test-inlay-meeting-hand>{{hand.name}}</li>
              {{/each}}
            </ol>
          {{else}}
            <p data-test-inlay-meeting-empty style={{EMPTY_STYLE}}>{{this.texts.noHands}}</p>
          {{/if}}
        </t.Content>

        <t.Content @value='reactions' style='display: grid; gap: 0.75rem'>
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
            <ul aria-label={{this.texts.reactionsList}} style={{LIST_STYLE}}>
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

        <t.Content @value='agenda' style='display: grid; gap: 0.75rem'>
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
                    <span data-test-inlay-meeting-agenda-current style={{CURRENT_STYLE}}>
                      {{this.texts.current}}
                    </span>
                  {{/if}}
                  {{#if item.minutesLabel}}
                    <span
                      data-test-inlay-meeting-agenda-minutes
                      style='font-size: 0.875rem; white-space: nowrap'
                    >{{item.minutesLabel}}</span>
                  {{/if}}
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
                </li>
              {{/each}}
            </ol>
          {{else}}
            <p data-test-inlay-meeting-empty style={{EMPTY_STYLE}}>{{this.texts.noAgenda}}</p>
          {{/if}}
          <form style='display: grid; gap: 0.375rem' {{on 'submit' this.addItem}}>
            <Label for={{this.fieldId 'item'}}>{{this.texts.newItem}}</Label>
            <div style='display: flex; gap: 0.5rem'>
              <Input
                id={{this.fieldId 'item'}}
                data-test-inlay-meeting-agenda-input
                style={{FIELD_STYLE}}
                autocomplete='off'
                @value={{this.itemDraft}}
                @onValueChange={{this.setItemDraft}}
              />
              <Button type='submit' data-test-inlay-meeting-agenda-add style={{ACCENT_STYLE}}>
                {{this.texts.addItem}}
              </Button>
            </div>
          </form>
        </t.Content>

        <t.Content @value='documents' style='display: grid; gap: 0.75rem'>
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
