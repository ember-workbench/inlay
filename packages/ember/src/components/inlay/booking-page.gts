import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { isDestroying } from '@ember/destroyable'
import { concat, fn } from '@ember/helper'
import { capabilities, on, setModifierManager } from '@ember/modifier'
import { guidFor } from '@ember/object/internals'
import type Owner from '@ember/owner'
import {
  Alert,
  Button,
  Input,
  Label,
  RadioGroup,
  Spinner,
  Switch,
  Textarea,
} from '@ember-joinery/ember'
import {
  bookingTexts,
  browserTimeZone,
  fillText,
  groupByDay,
  nextSlots,
  safeLink,
  slotsRange,
  whenText,
  zoneName,
} from '../../booking.ts'
import type {
  BookingConfirmation,
  BookingPageClient,
  BookingPageSummary,
  BookingSlot,
  BookingTexts,
  BookingVisitor,
  BookingVisitorField,
  DayView,
} from '../../booking.ts'

export interface BookingPageSignature {
  Args: {
    /** The client of the public routes: `createBookingClient` of `@inlay-ts/booking`. */
    client: BookingPageClient
    /** The id of the booking page. */
    pageId: string
    /** The texts of the host. Each text that it does not give is the default text. */
    texts?: Partial<BookingTexts> | undefined
    /** The IANA time zone of the visitor. The zone of the browser without it. */
    visitorTimeZone?: string
    /** The locale of the dates and the times. The locale of the browser without it. */
    locale?: string
    /** The clock. `Date.now` without it. */
    now?: () => number
  }
  Element: HTMLElement
}

/** The states of the page. `data-state` of the host has the state. */
type Status =
  | 'loading'
  | 'unavailable'
  | 'empty'
  | 'choosing'
  | 'submitting'
  | 'taken'
  | 'limited'
  | 'failed'
  | 'booked'

/** The code of an error of the client, or undefined. */
const codeOf = (error: unknown): string | undefined => {
  const code: unknown =
    typeof error === 'object' && error !== null ? Reflect.get(error, 'code') : undefined
  return typeof code === 'string' ? code : undefined
}

const fieldOf = (error: unknown): string | undefined => {
  const field: unknown =
    typeof error === 'object' && error !== null ? Reflect.get(error, 'field') : undefined
  return typeof field === 'string' ? field : undefined
}

const FIELDS: readonly BookingVisitorField[] = ['name', 'email', 'note']

/** Puts the focus on the element when it comes into the page. */
const focusNow = (element: HTMLElement) => element.focus()
const focusOnInsert = setModifierManager(
  () => ({
    capabilities: capabilities('3.22'),
    createModifier: (definition: typeof focusNow) => ({ definition }),
    installModifier(state: { definition: typeof focusNow }, element: HTMLElement) {
      state.definition(element)
    },
    updateModifier() {},
    destroyModifier() {},
  }),
  focusNow,
)

/**
 * The public page of a booking page (WI-B6). A visitor chooses a day and a time, types a name
 * and an email, and books. The page shows the times in the zone of the visitor, with a switch to
 * the zone of the page.
 *
 * The livery of a host (DEC-9): the texts come from `@texts`, and the look from these CSS custom
 * properties, each with a Joinery token as its default: `--inlay-booking-accent`,
 * `--inlay-booking-accent-foreground`, `--inlay-booking-radius`, `--inlay-booking-font`,
 * `--inlay-booking-background` and `--inlay-booking-foreground`.
 *
 * Text from the visitor shows as text only.
 */
export default class BookingPage extends Component<BookingPageSignature> {
  readonly id = guidFor(this)

  @tracked status: Status = 'loading'
  @tracked page: BookingPageSummary | undefined
  @tracked slots: BookingSlot[] = []
  @tracked chosenDay: string | null = null
  @tracked chosenStart: number | null = null
  @tracked inPageZone = false
  @tracked name = ''
  @tracked email = ''
  @tracked note = ''
  @tracked problems: BookingVisitorField[] = []
  @tracked noSlotChosen = false
  @tracked offered: BookingSlot[] = []
  @tracked booking: BookingConfirmation | undefined
  @tracked bookedName = ''
  /** The last request of a booking, and its key. */
  #sent: { request: string; key: string } | undefined

  constructor(owner: Owner, args: BookingPageSignature['Args']) {
    super(owner, args)
    void this.load()
  }

  get texts(): BookingTexts {
    return bookingTexts(this.args.texts)
  }

  get visitorZone(): string {
    return this.args.visitorTimeZone ?? browserTimeZone()
  }

  /** The zone of the times on the page. */
  get zone(): string {
    return this.inPageZone && this.page ? this.page.timeZone : this.visitorZone
  }

  get showZoneSwitch(): boolean {
    return this.page !== undefined && this.page.timeZone !== this.visitorZone
  }

  get zoneLine(): string {
    return fillText(this.texts.timesIn, { zone: zoneName(this.zone) })
  }

  get switchLabel(): string {
    return fillText(this.texts.usePageZone, { zone: zoneName(this.page?.timeZone ?? '') })
  }

  get days(): DayView[] {
    return groupByDay(this.slots, this.zone, this.args.locale)
  }

  /** The chosen day: the day of the chosen time, the day that the visitor chose, or the first day. */
  get day(): DayView | undefined {
    const days = this.days
    const ofStart =
      this.chosenStart === null
        ? undefined
        : days.find(day => day.slots.some(slot => slot.start === this.chosenStart))
    return ofStart ?? days.find(day => day.key === this.chosenDay) ?? days[0]
  }

  get dayKey(): string | null {
    return this.day?.key ?? null
  }

  get isLoading(): boolean {
    return this.status === 'loading'
  }

  get isUnavailable(): boolean {
    return this.status === 'unavailable'
  }

  get isTaken(): boolean {
    return this.status === 'taken'
  }

  get chosenTime(): string | null {
    return this.chosenStart === null ? null : String(this.chosenStart)
  }

  get offeredViews() {
    return this.offered.map(slot => ({
      key: String(slot.start),
      label: whenText(slot, this.zone, this.args.locale),
      slot,
    }))
  }

  get showPicker(): boolean {
    return ['choosing', 'submitting', 'taken', 'limited', 'failed'].includes(this.status)
  }

  get submitting(): boolean {
    return this.status === 'submitting'
  }

  get message(): string | null {
    const texts = this.texts
    switch (this.status) {
      case 'unavailable':
        return texts.unavailable
      case 'empty':
        return texts.noSlots
      case 'taken':
        return texts.slotTaken
      case 'limited':
        return texts.rateLimited
      case 'failed':
        return texts.failed
      default:
        return null
    }
  }

  get messageIsError(): boolean {
    return this.status === 'unavailable' || this.status === 'failed' || this.status === 'limited'
  }

  /** The problem text of each field, or null. */
  get problemOf(): Record<BookingVisitorField, string | null> {
    const texts = this.texts
    const has = (field: BookingVisitorField) => this.problems.includes(field)
    return {
      name: has('name') ? texts.nameProblem : null,
      email: has('email') ? texts.emailProblem : null,
      note: has('note') ? texts.noteProblem : null,
    }
  }

  get bookedWhen(): string {
    const booking = this.booking
    if (!booking) return ''
    return fillText(this.texts.bookedWhen, {
      title: this.page?.title ?? '',
      when: whenText(booking, this.zone, this.args.locale),
    })
  }

  get bookedThanks(): string {
    return fillText(this.texts.bookedThanks, { name: this.bookedName })
  }

  get meetingLink(): string | undefined {
    return safeLink(this.booking?.meetingUrl)
  }

  fieldId = (field: string) => `${this.id}-${field}`

  load = async () => {
    this.status = 'loading'
    const { client, pageId } = this.args
    try {
      const page = await client.page(pageId)
      const slots = await client.slots(
        pageId,
        slotsRange((this.args.now ?? Date.now)(), page.maxDaysAhead),
      )
      if (isDestroying(this)) return
      this.page = page
      this.slots = slots
      this.status = slots.length === 0 ? 'empty' : 'choosing'
    } catch {
      if (!isDestroying(this)) this.status = 'unavailable'
    }
  }

  retry = () => void this.load()

  chooseDay = (key: string) => {
    this.chosenDay = key
    this.chosenStart = null
  }

  chooseTime = (key: string) => {
    this.chosenStart = Number(key)
    this.noSlotChosen = false
    if (this.status === 'taken') this.status = 'choosing'
  }

  chooseOffered = (slot: BookingSlot) => {
    this.chosenStart = slot.start
    this.offered = []
    this.noSlotChosen = false
    this.status = 'choosing'
  }

  setZone = (inPageZone: boolean) => {
    this.inPageZone = inPageZone
  }

  setName = (value: string) => (this.name = value)
  setEmail = (value: string) => (this.email = value)
  setNote = (value: string) => (this.note = value)

  submit = async (event: Event) => {
    event.preventDefault()
    if (this.submitting) return
    const form = event.currentTarget as HTMLFormElement
    const visitor: BookingVisitor = { name: this.name, email: this.email }
    if (this.note !== '') visitor.note = this.note
    this.problems = this.args.client.checkVisitor(visitor)
    this.noSlotChosen = this.chosenStart === null
    const first = this.problems[0]
    if (first !== undefined) {
      form.querySelector<HTMLElement>(`#${CSS.escape(this.fieldId(first))}`)?.focus()
      return
    }
    const start = this.chosenStart
    if (start === null) return
    this.status = 'submitting'
    try {
      const booking = await this.args.client.book(this.args.pageId, start, visitor, {
        idempotencyKey: this.#keyOf(start, visitor),
      })
      if (isDestroying(this)) return
      this.booking = booking
      this.bookedName = visitor.name.trim()
      this.status = 'booked'
    } catch (error) {
      if (!isDestroying(this)) await this.#failed(error, start)
    }
  }

  /**
   * The key of a booking request. The same request has the same key: when the answer of the first
   * one was lost, the server gives the booking that it made, and does not refuse the taken slot.
   */
  #keyOf(start: number, visitor: BookingVisitor): string {
    const request = JSON.stringify([this.args.pageId, start, visitor])
    if (this.#sent?.request !== request) this.#sent = { request, key: crypto.randomUUID() }
    return this.#sent.key
  }

  async #failed(error: unknown, start: number) {
    const code = codeOf(error)
    if (code === 'SLOT_TAKEN' || code === 'SLOT_UNAVAILABLE') return this.#taken(start)
    if (code === 'RATE_LIMITED') {
      this.status = 'limited'
      return
    }
    const field = fieldOf(error)?.replace(/^visitor\./, '')
    if (code === 'INVALID_INPUT' && FIELDS.includes(field as BookingVisitorField)) {
      this.problems = [field as BookingVisitorField]
      this.status = 'choosing'
      return
    }
    this.status = 'failed'
  }

  /** Reads the open times again, and offers the next ones after the taken `start`. */
  async #taken(start: number) {
    try {
      const page = this.page
      if (page)
        this.slots = await this.args.client.slots(
          this.args.pageId,
          slotsRange((this.args.now ?? Date.now)(), page.maxDaysAhead),
        )
    } catch {
      // The old list without the taken slot is the best that the page has.
    }
    if (isDestroying(this)) return
    this.slots = this.slots.filter(slot => slot.start !== start)
    this.offered = nextSlots(this.slots, start, 3)
    this.chosenStart = null
    this.status = 'taken'
  }

  <template>
    <section
      data-test-inlay-booking-page
      data-state={{this.status}}
      aria-labelledby={{if this.page (concat this.id '-title')}}
      aria-label={{unless this.page this.texts.loading}}
      aria-busy={{if this.submitting 'true' 'false'}}
      style='display: grid; gap: 1rem; padding: 1rem; font-family: var(--inlay-booking-font, inherit); background: var(--inlay-booking-background, var(--background)); color: var(--inlay-booking-foreground, var(--foreground)); border-radius: var(--inlay-booking-radius, var(--radius))'
      ...attributes
    >
      {{#if this.page}}
        <h2
          id='{{this.id}}-title'
          data-test-inlay-booking-title
          style='margin: 0; font-size: 1.25rem; font-weight: 600'
        >
          {{this.page.title}}
        </h2>
      {{/if}}

      {{#if this.isLoading}}
        <p style='display: flex; align-items: center; gap: 0.5rem; margin: 0'>
          <Spinner @label={{this.texts.loading}} />
          <span aria-hidden='true'>{{this.texts.loading}}</span>
        </p>
      {{/if}}

      {{#if this.message}}
        {{#if this.messageIsError}}
          <Alert @variant='destructive' data-test-inlay-booking-message as |a|>
            <a.Description>{{this.message}}</a.Description>
          </Alert>
        {{else}}
          <Alert role='status' data-test-inlay-booking-message as |a|>
            <a.Description>{{this.message}}</a.Description>
          </Alert>
        {{/if}}
      {{/if}}

      {{#if this.isUnavailable}}
        <div>
          <Button @variant='outline' data-test-inlay-booking-retry {{on 'click' this.retry}}>
            {{this.texts.retry}}
          </Button>
        </div>
      {{/if}}

      {{#if this.isTaken}}
        <ul style='display: grid; gap: 0.5rem; margin: 0; padding: 0; list-style: none'>
          {{#each this.offeredViews key='key' as |offer|}}
            <li>
              <Button
                @variant='outline'
                type='button'
                data-test-inlay-booking-offered
                {{on 'click' (fn this.chooseOffered offer.slot)}}
              >
                {{offer.label}}
              </Button>
            </li>
          {{/each}}
        </ul>
      {{/if}}

      {{#if this.showPicker}}
        <div style='display: grid; gap: 0.5rem'>
          <p data-test-inlay-booking-zone style='margin: 0'>{{this.zoneLine}}</p>
          {{#if this.showZoneSwitch}}
            <div style='display: flex; align-items: center; gap: 0.5rem'>
              <Switch
                id='{{this.id}}-zone'
                @checked={{this.inPageZone}}
                @onCheckedChange={{this.setZone}}
                data-test-inlay-booking-zone-switch
              />
              <Label for='{{this.id}}-zone'>{{this.switchLabel}}</Label>
            </div>
          {{/if}}
        </div>

        <form novalidate style='display: grid; gap: 1rem' {{on 'submit' this.submit}}>
          <fieldset style='display: grid; gap: 0.5rem; margin: 0; padding: 0; border: 0'>
            <legend
              id='{{this.id}}-days'
              style='font-weight: 600; padding: 0'
            >{{this.texts.dayPicker}}</legend>
            <RadioGroup
              @value={{this.dayKey}}
              @onValueChange={{this.chooseDay}}
              aria-labelledby='{{this.id}}-days'
              style='display: flex; flex-wrap: wrap; gap: 0.75rem'
              as |group|
            >
              {{#each this.days key='key' as |day|}}
                <div style='display: flex; align-items: center; gap: 0.5rem'>
                  <group.Item
                    @value={{day.key}}
                    id='{{this.id}}-day-{{day.key}}'
                    data-test-inlay-booking-day-radio
                  />
                  <Label
                    for='{{this.id}}-day-{{day.key}}'
                    data-test-inlay-booking-day
                  >{{day.label}}</Label>
                </div>
              {{/each}}
            </RadioGroup>
          </fieldset>

          <fieldset style='display: grid; gap: 0.5rem; margin: 0; padding: 0; border: 0'>
            <legend
              id='{{this.id}}-times'
              style='font-weight: 600; padding: 0'
            >{{this.texts.slotPicker}}</legend>
            <RadioGroup
              @value={{this.chosenTime}}
              @onValueChange={{this.chooseTime}}
              aria-labelledby='{{this.id}}-times'
              aria-describedby={{if this.noSlotChosen (concat this.id '-slot-problem')}}
              style='display: flex; flex-wrap: wrap; gap: 0.75rem'
              as |group|
            >
              {{#each this.day.slots key='key' as |slot|}}
                <div style='display: flex; align-items: center; gap: 0.5rem'>
                  <group.Item
                    @value={{slot.key}}
                    id='{{this.id}}-time-{{slot.key}}'
                    data-test-inlay-booking-time-radio
                  />
                  <Label
                    for='{{this.id}}-time-{{slot.key}}'
                    data-test-inlay-booking-time
                  >{{slot.label}}</Label>
                </div>
              {{/each}}
            </RadioGroup>
            {{#if this.noSlotChosen}}
              <p
                id='{{this.id}}-slot-problem'
                data-test-inlay-booking-problem
                style='margin: 0; color: var(--destructive)'
              >
                {{this.texts.chooseSlot}}
              </p>
            {{/if}}
          </fieldset>

          <fieldset style='display: grid; gap: 0.75rem; margin: 0; padding: 0; border: 0'>
            <legend style='font-weight: 600; padding: 0'>{{this.texts.formTitle}}</legend>
            <div style='display: grid; gap: 0.25rem'>
              <Label for={{this.fieldId 'name'}}>{{this.texts.name}}</Label>
              <Input
                id={{this.fieldId 'name'}}
                type='text'
                autocomplete='name'
                maxlength='100'
                @value={{this.name}}
                @onValueChange={{this.setName}}
                aria-invalid={{if this.problemOf.name 'true' 'false'}}
                aria-describedby={{if
                  this.problemOf.name
                  (concat (this.fieldId 'name') '-problem')
                }}
                data-test-inlay-booking-name
              />
              {{#if this.problemOf.name}}
                <p
                  id='{{this.fieldId "name"}}-problem'
                  data-test-inlay-booking-problem
                  style='margin: 0; color: var(--destructive)'
                >
                  {{this.problemOf.name}}
                </p>
              {{/if}}
            </div>
            <div style='display: grid; gap: 0.25rem'>
              <Label for={{this.fieldId 'email'}}>{{this.texts.email}}</Label>
              <Input
                id={{this.fieldId 'email'}}
                type='email'
                autocomplete='email'
                @value={{this.email}}
                @onValueChange={{this.setEmail}}
                aria-invalid={{if this.problemOf.email 'true' 'false'}}
                aria-describedby={{if
                  this.problemOf.email
                  (concat (this.fieldId 'email') '-problem')
                }}
                data-test-inlay-booking-email
              />
              {{#if this.problemOf.email}}
                <p
                  id='{{this.fieldId "email"}}-problem'
                  data-test-inlay-booking-problem
                  style='margin: 0; color: var(--destructive)'
                >
                  {{this.problemOf.email}}
                </p>
              {{/if}}
            </div>
            <div style='display: grid; gap: 0.25rem'>
              <Label for={{this.fieldId 'note'}}>{{this.texts.note}}</Label>
              <Textarea
                id={{this.fieldId 'note'}}
                @value={{this.note}}
                @onValueChange={{this.setNote}}
                aria-invalid={{if this.problemOf.note 'true' 'false'}}
                aria-describedby={{if
                  this.problemOf.note
                  (concat (this.fieldId 'note') '-problem')
                }}
                data-test-inlay-booking-note
              />
              {{#if this.problemOf.note}}
                <p
                  id='{{this.fieldId "note"}}-problem'
                  data-test-inlay-booking-problem
                  style='margin: 0; color: var(--destructive)'
                >
                  {{this.problemOf.note}}
                </p>
              {{/if}}
            </div>
          </fieldset>

          <div>
            <Button
              type='submit'
              disabled={{this.submitting}}
              data-test-inlay-booking-submit
              style='background: var(--inlay-booking-accent, var(--primary)); color: var(--inlay-booking-accent-foreground, var(--primary-foreground)); border-radius: var(--inlay-booking-radius, var(--radius))'
            >
              {{if this.submitting this.texts.submitting this.texts.submit}}
            </Button>
          </div>
        </form>
      {{/if}}

      {{#if this.booking}}
        <div data-test-inlay-booking-confirmation role='status' style='display: grid; gap: 0.5rem'>
          <h3
            tabindex='-1'
            data-test-inlay-booking-confirmation-title
            style='margin: 0; font-size: 1.125rem; font-weight: 600'
            {{focusOnInsert}}
          >
            {{this.texts.bookedTitle}}
          </h3>
          <p style='margin: 0'>{{this.bookedWhen}}</p>
          <p style='margin: 0'>{{this.bookedThanks}}</p>
          {{#if this.meetingLink}}
            <p style='margin: 0'>
              <a
                href={{this.meetingLink}}
                rel='noopener noreferrer'
                target='_blank'
                data-test-inlay-booking-meeting
                style='color: var(--inlay-booking-accent, var(--primary)); text-decoration: underline'
              >
                {{this.texts.joinMeeting}}
              </a>
            </p>
          {{else}}
            <p style='margin: 0'>{{this.texts.noMeeting}}</p>
          {{/if}}
        </div>
      {{/if}}

      {{#if this.texts.brand}}
        <p
          data-test-inlay-booking-brand
          style='margin: 0; font-size: 0.75rem; color: var(--muted-foreground)'
        >
          {{this.texts.brand}}
        </p>
      {{/if}}
    </section>
  </template>
}
