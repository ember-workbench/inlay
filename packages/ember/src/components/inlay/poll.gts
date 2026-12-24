import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { isDestroying, registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { guidFor } from '@ember/object/internals'
import type Owner from '@ember/owner'
import { htmlSafe } from '@ember/template'
import type { SafeString } from '@ember/template'
import { Button, Checkbox, Icon, Input, Label, RadioGroup } from '@ember-joinery/ember'
import type { IconNode } from '@ember-joinery/ember'
import { peopleHere, setWriting, writers } from '@inlay-ts/core'
import type { PeerUser, Poll as PollModel, PollState, PresenceAwareness } from '@inlay-ts/core'
import { attach } from '../../attach.ts'
import { initialsOf, safeColor } from '../../board.ts'
import { PollDraft } from '../../poll-draft.ts'
import '../../poll.css'

export interface PollSignature {
  Args: {
    /** The poll: `new Poll(handle, id)` of `@inlay-ts/core`. */
    poll: PollModel
    /**
     * The id of the local user. The vote of the user is the key of this id, and the creator of a
     * poll is this id. Keep it the same after a reload, or the person loses the two.
     */
    user: string
    /**
     * The awareness of the document. With it, the poll counts the people here, says who writes a
     * poll, and lets the others close a poll when its creator is away. The id of a person is the
     * field `person`, or else the id of `user`.
     */
    awareness?: PresenceAwareness | undefined
    /** True: each row shows who voted, and the poll says who it waits for. For a call. */
    showVoters?: boolean | undefined
    /**
     * The draft of the person. The component makes one without it. Give it when the host takes
     * the poll off the page and puts it back, so the text of the draft stays.
     */
    draft?: PollDraft | undefined
    /**
     * Tells the others that the poll started, for example in a chat. With it, the form has a
     * checkbox for it. It gets the question.
     */
    onAnnounce?: ((question: string) => void) | undefined
    /** The origin of each write, for example the undo scope of the person. */
    origin?: unknown
    /**
     * True: the poll shows the question and the votes, and a person cannot vote, write, edit,
     * close or open it. The options are disabled, and the results always show.
     */
    readOnly?: boolean | undefined
  }
  Element: HTMLElement
}

const POLL: IconNode = [
  ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16' }],
  ['path', { d: 'M7 16h8' }],
  ['path', { d: 'M7 11h12' }],
  ['path', { d: 'M7 6h3' }],
]
const CHECK: IconNode = [['path', { d: 'M20 6 9 17l-5-5' }]]
const CROSS: IconNode = [['path', { d: 'M18 6 6 18M6 6l12 12' }]]
const LOCK: IconNode = [['path', { d: 'M5 11h14v11H5zM7 11V7a5 5 0 0 1 10 0v4' }]]

/** The faces that a row shows. The rest is a number. */
const FACES = 5
/** The names that the turnout shows. The rest is a number. */
const WAITING = 3
const HINTS = ['For example: Tuesday', 'For example: Thursday']

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`
const votes = (count: number) => plural(count, 'vote', 'votes')
const firstName = (name: string) => name.trim().split(/\s+/u)[0] ?? ''
const list = (names: readonly string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`

interface Face {
  key: string
  initials: string
  style: SafeString | undefined
}

interface Row {
  id: string
  label: string
  inputId: string
  votesId: string
  mine: boolean
  count: number
  percent: string
  /** The width of the bar. */
  bar: SafeString
  /** What a screen reader says after the name of the option. */
  votes: string
  faces: Face[]
}

/** The first text of a form gets the focus: the button that opened the form is gone. */
const focusFirst = (form: HTMLElement) => {
  form.querySelector('input')?.focus()
  return undefined
}

const focus = (element: HTMLElement) => {
  element.focus()
  return undefined
}

/**
 * A co-edited poll (FR-8), as one card. A person writes the question and the options, and starts
 * the poll. The draft is on the device of that person until then. Each user has one vote: a new
 * vote replaces the old one, and a click on the vote takes it back. The tally counts the votes on
 * read. The person who wrote the poll closes it and edits it.
 *
 * A poll is not a secure ballot: a client can write a vote with the id of a different user, and
 * hidden results are in the document.
 */
export default class Poll extends Component<PollSignature> {
  /** Changes at each change of the poll or of the people, so the getters read them again. */
  @tracked private changes = 0
  readonly id = guidFor(this)
  readonly draft: PollDraft
  #element: HTMLElement | undefined
  /** True while an arrow key is down in the options. */
  #arrowKey = false

  constructor(owner: Owner, args: PollSignature['Args']) {
    super(owner, args)
    this.draft = args.draft ?? new PollDraft()
    registerDestructor(
      this,
      args.poll.onChange(() => this.changes++),
    )
    const { awareness } = args
    if (!awareness) return
    // After the render: a host page can show the awareness that this changes.
    void Promise.resolve().then(() => {
      if (!isDestroying(this)) this.#tellWriting()
    })
    const stop = awareness.onChange(() => this.changes++)
    registerDestructor(this, () => {
      stop()
      setWriting(awareness, false)
    })
  }

  /** Tells the others if this person writes a poll that is not in the document yet. */
  #tellWriting(): void {
    const { awareness, readOnly } = this.args
    if (!awareness || readOnly) return
    const writing = this.draft.isWriting && this.isEmpty
    const said = awareness.getStates().get(awareness.clientId)?.['writing'] === true
    if (writing !== said) setWriting(awareness, writing)
  }

  // The poll of the document.

  get poll(): PollState {
    void this.changes
    return this.args.poll.state()
  }

  get isEmpty(): boolean {
    return this.poll.question === '' && this.poll.options.length === 0
  }

  get isForm(): boolean {
    const { isWriting, isAsking, isRelabelling } = this.draft
    return !this.args.readOnly && (isWriting || isAsking || isRelabelling)
  }

  get state(): string {
    if (this.isForm) {
      if (this.draft.isWriting) return 'writing'
      return this.draft.isAsking ? 'asking' : 'relabelling'
    }
    if (this.isEmpty) return 'empty'
    return this.poll.closed ? 'closed' : 'open'
  }

  get mine(): string | null {
    void this.changes
    const option = this.args.poll.voteOf(this.args.user)
    // A vote for an option of an older question is no vote.
    return this.poll.options.some(({ id }) => id === option) ? option : null
  }

  /** A person cannot vote in a closed poll, or in a read-only poll. */
  get disabled(): boolean {
    return this.poll.closed || this.args.readOnly === true
  }

  /** Hidden results show after the vote of the person, and to each person when the poll closes. */
  get revealed(): boolean {
    return !this.poll.hideResults || this.disabled || this.rows.some(row => row.mine)
  }

  // The people.

  get people(): PeerUser[] {
    void this.changes
    return this.args.awareness ? peopleHere(this.args.awareness) : []
  }

  get writers(): PeerUser[] {
    void this.changes
    return this.args.awareness ? writers(this.args.awareness) : []
  }

  get name(): string {
    return this.people.find(({ id }) => id === this.args.user)?.name ?? ''
  }

  get isCreator(): boolean {
    return this.poll.creator?.id === this.args.user
  }

  /** With no awareness, the component does not know who is here: the creator counts as here. */
  get creatorAway(): boolean {
    const { creator } = this.poll
    return (
      creator !== undefined &&
      this.args.awareness !== undefined &&
      !this.people.some(({ id }) => id === creator.id)
    )
  }

  /** A poll with no creator is of each person. */
  get canEdit(): boolean {
    return !this.args.readOnly && (!this.poll.creator || this.isCreator)
  }

  get canClose(): boolean {
    return !this.args.readOnly && (this.canEdit || this.creatorAway)
  }

  get rows(): Row[] {
    void this.changes
    const { mine, people } = this
    const voters = this.args.poll.voters()
    const total = Object.values(voters).flat().length
    return this.poll.options.map(({ id, label }) => {
      const users = voters[id] ?? []
      const here = people.filter(person => users.includes(person.id))
      const percent = `${total ? Math.round((users.length * 100) / total) : 0}%`
      const shown = this.args.showVoters ? here.slice(0, FACES) : []
      const rest = this.args.showVoters ? users.length - shown.length : 0
      const names = shown.map(person => person.name)
      return {
        id,
        label,
        inputId: `${this.id}-${id}`,
        votesId: `${this.id}-${id}-votes`,
        mine: mine === id,
        count: users.length,
        percent,
        bar: htmlSafe(`inline-size: ${percent}`),
        votes: [votes(users.length), ...(names.length ? [`: ${list(names)}`] : [])].join(''),
        faces: [
          ...shown.map(person => ({
            key: person.id,
            initials: initialsOf(person.name),
            style: htmlSafe(`background: ${safeColor(person.color)}`),
          })),
          ...(rest > 0 ? [{ key: '+', initials: `+${rest}`, style: undefined }] : []),
        ],
      }
    })
  }

  // The texts.

  get turnout(): string {
    void this.changes
    const here = this.people
    const { voted, people, waiting } = this.args.poll.turnout(here.map(({ id }) => id))
    if (!here.length) return `${voted} voted`
    if (!this.args.showVoters) return `${voted} of ${people} voted`
    const names = here
      .filter(({ id }) => waiting.includes(id))
      .map(({ name }) => firstName(name) || 'a guest')
    const more = names.length - WAITING
    const shown = more > 0 ? [...names.slice(0, WAITING), `${more} more`] : names
    const wait = shown.length && !this.poll.closed ? ` · waiting for ${list(shown)}` : ''
    return `${voted} of ${plural(people, 'person', 'people')} voted${wait}`
  }

  get help(): string | null {
    if (this.args.readOnly) return null
    if (this.poll.closed)
      return this.args.showVoters ? null : 'The poll is closed. Votes are final.'
    if (this.mine === null) {
      return this.revealed ? 'Pick one.' : 'Pick one. The results show after you vote.'
    }
    // In a call, the row with the mark says it.
    if (this.args.showVoters) return null
    return 'You voted. You can change your vote until the poll closes.'
  }

  get hasHint(): boolean {
    return !this.disabled && !this.args.showVoters
  }

  get result(): string | null {
    if (!this.poll.closed) return null
    const total = this.rows.reduce((sum, { count }) => sum + count, 0)
    if (total === 0) return 'Nobody voted.'
    const most = Math.max(...this.rows.map(({ count }) => count))
    const first = this.rows.filter(({ count }) => count === most).map(({ label }) => label)
    return first.length === 1
      ? `${first[0]} wins with ${most} of ${votes(total)}.`
      : `${list(first)} tie with ${most} of ${votes(total)} each.`
  }

  get owner(): string {
    const { creator, closed } = this.poll
    const verb = closed ? 'reopen' : 'close'
    if (!creator) return this.args.readOnly ? '' : `Each person can ${verb} this poll`
    if (this.isCreator && !this.args.readOnly) return `You asked this · you can ${verb} it`
    const name = creator.name || 'a person who is not here'
    const asked = `Asked by ${name}`
    if (this.args.readOnly) return asked
    const short = firstName(creator.name) || 'that person'
    return this.creatorAway
      ? `${asked} · ${short} is away, so you can ${verb} it`
      : `${asked} · only ${short} can ${verb} it`
  }

  get emptyNote(): string | null {
    const names = this.writers.map(({ name }) => name)
    if (names.length) return `${list(names)} ${names.length === 1 ? 'is' : 'are'} writing a poll`
    return this.canWrite && this.name ? `Other people see “${this.name} is writing a poll”.` : null
  }

  /** One person writes at a time. */
  get canWrite(): boolean {
    return !this.args.readOnly && this.writers.length === 0
  }

  get draftNote(): string {
    return this.isEmpty && this.people.length > 1
      ? `Draft · the others see “${this.name} is writing a poll”`
      : 'Draft · only you can see it'
  }

  get draftRows() {
    return this.draft.options.map((option, index) => ({
      ...option,
      number: index + 1,
      inputId: `${this.id}-draft-${option.id}`,
      hint: this.args.showVoters ? 'Add an option' : (HINTS[index] ?? `Option ${index + 1}`),
    }))
  }

  /** In a call the form is shorter: the last row is always empty, and an empty row is no option. */
  get hasRowTools(): boolean {
    return this.draft.isWriting && !this.args.showVoters
  }

  get problem(): string | null {
    if (!this.draft.hasProblem) return null
    const { isRelabelling } = this.draft
    if (this.canEdit)
      return isRelabelling
        ? 'Each option needs a label.'
        : 'Write a question and two or more options.'
    const name = this.poll.creator?.name || 'A different person'
    if (isRelabelling) return `${name} edited this poll. Cancel to see it.`
    return `${name} started this poll first. Discard your draft to see it.`
  }

  get voteCount(): number {
    void this.changes
    return this.args.poll.turnout([]).voted
  }

  get askText(): string {
    const people = plural(this.voteCount, 'person', 'people')
    const ask = `${people} voted. A change to the question or the options deletes their votes, and the poll starts again.`
    if (this.draft.isInterrupted) return ask
    return `${ask} To fix a spelling mistake only, edit the label: label edits keep the votes.`
  }

  // What the person does.

  vote = (option: string) => {
    if (this.disabled) return
    this.args.poll.vote(this.args.user, option, this.args.origin)
  }

  /**
   * A click on the vote of the person takes it back. It hears the click on its way down to the
   * radio, before the group sets the vote: after that, each click is on the vote of the person.
   */
  takeBack = (event: Event) => {
    // The group clicks the radio that an arrow key moves the focus to. That is not a take back.
    if (this.#arrowKey) return
    const radio = event.target instanceof Element ? event.target.closest('[role="radio"]') : null
    if (!radio || this.disabled || radio.getAttribute('aria-checked') !== 'true') return
    event.stopPropagation()
    this.args.poll.unvote(this.args.user, this.args.origin)
  }

  keyDown = (event: KeyboardEvent) => (this.#arrowKey = event.key.startsWith('Arrow'))
  keyUp = () => (this.#arrowKey = false)

  toggle = () => {
    if (this.poll.closed) this.args.poll.open(this.args.origin)
    else this.args.poll.close(this.args.origin)
  }

  write = () => {
    this.draft.write()
    this.#tellWriting()
  }

  edit = () => this.draft.edit(this.poll, this.voteCount)
  deleteVotes = () => this.draft.deleteVotes()
  relabel = () => this.draft.relabel(this.poll)

  /** Cancels the question about the votes. */
  cancel = () => (this.draft.isInterrupted ? this.draft.back() : this.leaveForm())

  /** Closes the form. The focus goes to the poll, because the button that had it is gone. */
  leaveForm = () => {
    this.draft.done()
    this.#tellWriting()
    this.#element?.focus()
  }

  start = (event: Event) => {
    event.preventDefault()
    const { draft, args } = this
    // A different person can start the poll while this person writes: that poll stays.
    if (!draft.canStart || !this.canEdit) return draft.reject()
    if (!draft.mayReplace(this.voteCount)) return
    const question = draft.question.trim()
    args.poll.setup(question, draft.filled, args.origin, {
      creator: { id: args.user, name: this.name },
      hideResults: draft.hideResults,
    })
    this.leaveForm()
    if (draft.announce) args.onAnnounce?.(question)
  }

  saveLabels = (event: Event) => {
    event.preventDefault()
    const { draft, args } = this
    // A different person can edit a poll with no creator while this person writes the labels.
    if (!this.canEdit || draft.filled.length < draft.options.length) return draft.reject()
    args.poll.relabel(
      Object.fromEntries(draft.filled.map(({ id, label }) => [id, label])),
      args.origin,
    )
    this.leaveForm()
  }

  setQuestion = (value: string) => this.draft.setQuestion(value)
  setOption = (id: string, value: string) => this.draft.setOption(id, value)
  removeOption = (id: string, event: Event) => {
    // The button goes with its row, so the focus moves to the text of the row beside it.
    const row =
      event.target instanceof Element ? event.target.closest('.inlay-poll-draft-row') : null
    const inputs = [row?.nextElementSibling, row?.previousElementSibling].map(beside =>
      beside?.querySelector('input'),
    )
    inputs.find(Boolean)?.focus()
    this.draft.removeOption(id)
  }

  addOption = () => this.draft.addOption()
  setHideResults = (on: boolean | 'indeterminate') => (this.draft.hideResults = on === true)
  setAnnounce = (on: boolean | 'indeterminate') => (this.draft.announce = on === true)

  keep = (element: HTMLElement) => {
    this.#element = element
    return () => (this.#element = undefined)
  }

  <template>
    <section
      class='inlay-poll'
      data-test-inlay-poll
      data-state={{this.state}}
      data-voters={{if @showVoters 'true'}}
      aria-label='Poll'
      tabindex='-1'
      {{attach this.keep}}
      ...attributes
    >
      {{#if this.isForm}}
        {{#if this.draft.isAsking}}
          <div
            class='inlay-poll-ask'
            role='alertdialog'
            aria-labelledby='{{this.id}}-ask'
            aria-describedby='{{this.id}}-ask-text'
          >
            <p class='inlay-poll-ask-title' id='{{this.id}}-ask'>Edit a poll that has votes?</p>
            <p id='{{this.id}}-ask-text'>{{this.askText}}</p>
            <div class='inlay-poll-actions'>
              <Button class='inlay-poll-warn' {{on 'click' this.deleteVotes}}>Delete the votes and
                edit</Button>
              {{#unless this.draft.isInterrupted}}
                <Button @variant='outline' {{on 'click' this.relabel}}>Edit the labels only</Button>
              {{/unless}}
              <Button @variant='ghost' {{attach focus}} {{on 'click' this.cancel}}>Cancel</Button>
            </div>
          </div>
        {{else}}
          <form
            class='inlay-poll-form'
            aria-label={{if this.draft.isWriting 'Write the poll' 'Edit the labels'}}
            novalidate
            {{attach focusFirst}}
            {{on 'submit' (if this.draft.isWriting this.start this.saveLabels)}}
          >
            <p class='inlay-poll-pill' data-quiet data-test-inlay-poll-note>
              {{if this.draft.isWriting this.draftNote 'Labels only · the votes stay'}}
            </p>
            {{#if this.draft.isWriting}}
              <div class='inlay-poll-field'>
                <Label for='{{this.id}}-question-input'>Question</Label>
                <Input
                  class='inlay-poll-question-input'
                  id='{{this.id}}-question-input'
                  placeholder='Ask a question'
                  autocomplete='off'
                  @value={{this.draft.question}}
                  @onValueChange={{this.setQuestion}}
                />
              </div>
            {{else}}
              <p class='inlay-poll-question'>{{this.poll.question}}</p>
            {{/if}}
            <fieldset class='inlay-poll-options'>
              <legend>Options</legend>
              {{#each this.draftRows key='id' as |row|}}
                <div class='inlay-poll-draft-row'>
                  <span class='inlay-poll-ring' aria-hidden='true'></span>
                  <Label class='inlay-poll-hidden' for={{row.inputId}}>Option {{row.number}}</Label>
                  <Input
                    id={{row.inputId}}
                    data-test-inlay-poll-draft-option
                    placeholder={{row.hint}}
                    autocomplete='off'
                    @value={{row.label}}
                    @onValueChange={{fn this.setOption row.id}}
                  />
                  {{#if this.hasRowTools}}
                    <Button
                      type='button'
                      class='inlay-poll-remove'
                      @variant='ghost'
                      @size='icon'
                      aria-label='Remove option {{row.number}}'
                      {{on 'click' (fn this.removeOption row.id)}}
                    ><Icon @icon={{CROSS}} @size={{18}} /></Button>
                  {{/if}}
                </div>
              {{/each}}
              {{#if this.hasRowTools}}
                <Button
                  type='button'
                  class='inlay-poll-add'
                  @variant='outline'
                  {{on 'click' this.addOption}}
                >+ Add an option</Button>
              {{/if}}
            </fieldset>
            {{#if this.draft.isWriting}}
              <div class='inlay-poll-check'>
                <Checkbox
                  id='{{this.id}}-hide'
                  @checked={{this.draft.hideResults}}
                  @onCheckedChange={{this.setHideResults}}
                />
                <Label for='{{this.id}}-hide'>Hide the results until a person votes</Label>
              </div>
              {{#if @onAnnounce}}
                <div class='inlay-poll-check'>
                  <Checkbox
                    id='{{this.id}}-announce'
                    @checked={{this.draft.announce}}
                    @onCheckedChange={{this.setAnnounce}}
                  />
                  <Label for='{{this.id}}-announce'>Post in Chat when it starts</Label>
                </div>
              {{/if}}
            {{/if}}
            <div class='inlay-poll-actions inlay-poll-foot'>
              <Button type='submit' class='inlay-poll-main'>
                {{if this.draft.isWriting 'Start the poll' 'Save the labels'}}
              </Button>
              <Button type='button' @variant='ghost' {{on 'click' this.leaveForm}}>
                {{if this.draft.isWriting 'Discard' 'Cancel'}}
              </Button>
              {{#if this.problem}}
                <p class='inlay-poll-problem' role='alert'>{{this.problem}}</p>
              {{else if this.hasRowTools}}
                <p class='inlay-poll-tip'>Type in the last option to add one more. Two options at
                  least.</p>
              {{/if}}
            </div>
          </form>
        {{/if}}
      {{else if this.isEmpty}}
        <div class='inlay-poll-empty'>
          <span class='inlay-poll-icon' aria-hidden='true'><Icon
              @icon={{POLL}}
              @size={{24}}
            /></span>
          <p class='inlay-poll-empty-title'>This poll has no question yet</p>
          <p class='inlay-poll-empty-text'>Write a question and two or more options. Nobody can vote
            until you start the poll.</p>
          {{#if this.canWrite}}
            <Button class='inlay-poll-main' {{on 'click' this.write}}>Write the poll</Button>
          {{/if}}
          {{#if this.emptyNote}}
            <p class='inlay-poll-tip' role='status' data-test-inlay-poll-note>{{this.emptyNote}}</p>
          {{/if}}
        </div>
      {{else}}
        <div class='inlay-poll-status'>
          {{#if this.poll.closed}}
            <span class='inlay-poll-pill' data-quiet><Icon
                @icon={{LOCK}}
                @size={{13}}
                @strokeWidth={{2.4}}
              />Closed</span>
          {{else}}
            <span class='inlay-poll-pill'><span class='inlay-poll-dot'></span>Open</span>
          {{/if}}
          <span class='inlay-poll-turnout' data-test-inlay-poll-turnout>{{this.turnout}}</span>
          {{#if this.canEdit}}
            <Button
              class='inlay-poll-edit'
              @variant='ghost'
              data-test-inlay-poll-edit
              {{on 'click' this.edit}}
            >Edit</Button>
          {{/if}}
        </div>
        <p
          class='inlay-poll-question'
          id='{{this.id}}-question'
          data-test-inlay-poll-question
        >{{this.poll.question}}</p>
        {{#if this.help}}
          <p class='inlay-poll-help' data-test-inlay-poll-help>{{this.help}}</p>
        {{/if}}
        <RadioGroup
          class='inlay-poll-rows'
          @value={{this.mine}}
          @onValueChange={{this.vote}}
          @disabled={{this.disabled}}
          aria-labelledby='{{this.id}}-question'
          {{on 'click' this.takeBack capture=true}}
          {{on 'keydown' this.keyDown capture=true}}
          {{on 'keyup' this.keyUp}}
          {{on 'pointerdown' this.keyUp}}
          as |group|
        >
          {{#each this.rows key='id' as |row|}}
            <div class='inlay-poll-row' data-mine={{if row.mine 'true'}}>
              {{#if this.revealed}}
                <span class='inlay-poll-bar' style={{row.bar}} aria-hidden='true'></span>
              {{/if}}
              <group.Item
                class='inlay-poll-radio'
                @value={{row.id}}
                id={{row.inputId}}
                aria-describedby={{if this.revealed row.votesId}}
              />
              <Label
                class='inlay-poll-label'
                for={{row.inputId}}
                data-test-inlay-poll-option
              >{{row.label}}</Label>
              {{#if this.revealed}}
                <span
                  class='inlay-poll-hidden'
                  id={{row.votesId}}
                  data-test-inlay-poll-votes
                >{{row.votes}}</span>
                {{#if @showVoters}}
                  <span class='inlay-poll-faces' aria-hidden='true'>
                    {{#each row.faces key='key' as |face|}}
                      <span
                        class='inlay-poll-face'
                        style={{face.style}}
                        data-test-inlay-poll-face
                      >{{face.initials}}</span>
                    {{/each}}
                  </span>
                {{else}}
                  <span class='inlay-poll-count' aria-hidden='true'>{{row.count}}</span>
                {{/if}}
                <span class='inlay-poll-percent' aria-hidden='true'>{{row.percent}}</span>
              {{/if}}
            </div>
          {{/each}}
        </RadioGroup>
        {{#if this.result}}
          <p class='inlay-poll-result' role='status' data-test-inlay-poll-result>
            <Icon @icon={{CHECK}} @size={{18}} @strokeWidth={{2.4}} />{{this.result}}
          </p>
        {{/if}}
        <div class='inlay-poll-foot'>
          <span class='inlay-poll-tip' data-test-inlay-poll-owner>{{this.owner}}</span>
          {{#if this.canClose}}
            <Button @variant='outline' data-test-inlay-poll-toggle {{on 'click' this.toggle}}>
              {{if this.poll.closed 'Reopen the poll' 'Close the poll'}}
            </Button>
          {{/if}}
        </div>
        {{#if this.hasHint}}
          <p class='inlay-poll-tip'>Click an option to vote or change your vote. Click it again to
            take it back.</p>
        {{/if}}
      {{/if}}
    </section>
  </template>
}
