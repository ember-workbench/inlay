import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { htmlSafe } from '@ember/template'
import type Owner from '@ember/owner'
import type { Livery, Meeting } from '@inlay-ts/core'
import { fillText, meetingTexts } from '../../meeting.ts'
import type { MeetingTexts } from '../../meeting.ts'
import { minutesLeft, roomWhen } from '../../setup.ts'

export interface MeetingHeaderSignature {
  Args: {
    /** The meeting: its title and its time. */
    meeting: Meeting
    /** The brand and the mark of the livery. The header shows no brand without it. */
    livery?: Pick<Livery, 'brand' | 'mark'> | undefined
    /** The clock. `Date.now` without it. */
    now?: (() => number) | undefined
    /** The texts of the host. Each text that it does not give is the default text. */
    texts?: Partial<MeetingTexts> | undefined
    /** The heading level of the title: 1 (the default) for a room page. */
    level?: number | undefined
  }
  Element: HTMLElement
}

const STYLE = htmlSafe(
  'display: flex; flex-wrap: wrap; align-items: center; gap: 14px; padding: 12px 24px; ' +
    'font-family: var(--inlay-meeting-font, inherit); ' +
    'background: var(--inlay-meeting-background, var(--background)); ' +
    'color: var(--inlay-meeting-foreground, var(--foreground)); ' +
    'border-bottom: 1px solid color-mix(in srgb, var(--inlay-meeting-foreground, var(--foreground)) 22%, var(--inlay-meeting-background, var(--background)))',
)

const MARK = htmlSafe(
  'width: 32px; height: 32px; display: grid; place-items: center; font-weight: 700; ' +
    'background: var(--inlay-meeting-accent, var(--primary)); ' +
    'color: var(--inlay-meeting-accent-foreground, var(--primary-foreground)); ' +
    'border-radius: var(--inlay-meeting-radius, var(--radius))',
)

const RULE = htmlSafe(
  'width: 1px; height: 22px; ' +
    'background: color-mix(in srgb, var(--inlay-meeting-foreground, var(--foreground)) 22%, var(--inlay-meeting-background, var(--background)))',
)

const WHEN = htmlSafe(
  'margin-left: auto; ' +
    'color: color-mix(in srgb, var(--inlay-meeting-foreground, var(--foreground)) 78%, var(--inlay-meeting-background, var(--background)))',
)

const LEFT = htmlSafe(
  'padding: 3px 12px; font-size: 14px; ' +
    'background: var(--inlay-meeting-accent, var(--primary)); ' +
    'color: var(--inlay-meeting-accent-foreground, var(--primary-foreground)); ' +
    'border-radius: var(--inlay-meeting-radius, var(--radius))',
)

/**
 * The top of a meeting room (2026-12-17): the mark and the brand of the livery, the title, the
 * time, and the minutes left while the meeting runs. It reads the title and the time from the
 * meeting document, so it shows what the setup page wrote.
 */
export default class MeetingHeader extends Component<MeetingHeaderSignature> {
  /** Changes at each change of the meeting and each half minute, so the getters read again. */
  @tracked private tick = 0

  constructor(owner: Owner, args: MeetingHeaderSignature['Args']) {
    super(owner, args)
    registerDestructor(
      this,
      args.meeting.onChange(() => this.tick++),
    )
    const timer = setInterval(() => this.tick++, 30_000)
    registerDestructor(this, () => clearInterval(timer))
  }

  get texts(): MeetingTexts {
    return meetingTexts(this.args.texts)
  }

  get level(): string {
    return String(this.args.level ?? 1)
  }

  get info() {
    void this.tick
    return this.args.meeting.info()
  }

  get when(): string {
    return roomWhen(this.info)
  }

  get left(): string | undefined {
    const minutes = minutesLeft(this.info, (this.args.now ?? Date.now)())
    return minutes === undefined
      ? undefined
      : fillText(this.texts.minutesLeft, { minutes: String(minutes) })
  }

  <template>
    <header data-test-inlay-meeting-header style={{STYLE}} ...attributes>
      {{#if @livery}}
        <span aria-hidden='true' style={{MARK}}>{{@livery.mark}}</span>
        <span data-test-inlay-meeting-brand style='font-weight: 700'>{{@livery.brand}}</span>
        <span aria-hidden='true' style={{RULE}}></span>
      {{/if}}
      <div
        role='heading'
        aria-level={{this.level}}
        data-test-inlay-meeting-title
        style='margin: 0; font-size: 20px; font-weight: 700'
      >{{this.info.title}}</div>
      {{#if this.when}}
        <span data-test-inlay-meeting-when style={{WHEN}}>{{this.when}}</span>
      {{/if}}
      {{#if this.left}}
        <span data-test-inlay-meeting-left style={{LEFT}}>{{this.left}}</span>
      {{/if}}
    </header>
  </template>
}
