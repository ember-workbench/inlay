import type { TOC } from '@ember/component/template-only'
import { htmlSafe } from '@ember/template'
import { initialsOf, progressParts, safeColor } from '../../board.ts'
import type {
  BoardCardPerson,
  BoardCardProgress,
  BoardCardTag,
  BoardCardTone,
} from '../../board.ts'
import { inkOn } from '../../ink.ts'
import '../../board.css'

export interface BoardCardSignature {
  Args: {
    /** The title of the card. */
    title: string
    /** A second line under the title, for example the customer. */
    subtitle?: string
    /**
     * The parts of the work: a bar with one part for each one. A screen reader does not read the
     * bar, so give the same fact as text in `@status`. With a total of 0, the card has no bar.
     */
    progress?: BoardCardProgress
    /** A short status, at the start of the foot row. The avatar is then at the end of the row. */
    status?: string
    /** The colour of the status. The default is `neutral`. The text must say the same. */
    statusTone?: BoardCardTone
    /** The tag chips, in order. A card with no tag has no tag row. */
    tags?: ReadonlyArray<BoardCardTag>
    /** The person who has the card. The card shows an avatar with the initials. */
    assignee?: BoardCardPerson
    /** The due date as text, for example `Jan 8`. */
    due?: string
    /**
     * The colour of the ring (a hex colour): a different person selects the card. With no
     * `@ring`, the card has no ring and no name tag.
     */
    ring?: string
    /** The text of the name tag of the ring: the names of the people who select the card. */
    ringLabel?: string
    /** True when this person selects the card: the card has a ring in the colour of the text. */
    selected?: boolean
    /** True when the card does not match a find text: the card is dim. */
    dim?: boolean
  }
  Element: HTMLDivElement
}

/** The colours are hex colours (`safeColor` checks them), so they are safe in a style. */
const background = (color: string) => htmlSafe(`background: ${safeColor(color)}`)
const face = (color: string) =>
  htmlSafe(`background: ${safeColor(color)}; color: ${inkOn(safeColor(color))}`)
const ringStyle = (color: string | undefined) =>
  color === undefined
    ? undefined
    : htmlSafe(
        `--inlay-board-ring: ${safeColor(color)}; --inlay-board-ring-ink: ${inkOn(safeColor(color))}`,
      )
const ringColor = (color: string | undefined) =>
  color === undefined ? undefined : safeColor(color)

const partsOf = (progress: BoardCardProgress | undefined) => progressParts(progress)
const partState = (done: boolean) => (done ? 'done' : 'open')

/** The tags of the card, each with a dot in its colour. */
const CardTags: TOC<{ Args: Pick<BoardCardSignature['Args'], 'tags'> }> = <template>
  {{#if @tags.length}}
    <div class='inlay-board-card-tags' data-test-inlay-board-card-tags>
      {{#each @tags as |tag|}}
        <span class='inlay-board-card-tag' data-test-inlay-board-card-tag><span
            class='inlay-board-card-dot'
            style={{background tag.color}}
          ></span>{{tag.name}}</span>
      {{/each}}
    </div>
  {{/if}}
</template>

/** The steps of the card: one part of the bar for each step. */
const CardProgress: TOC<{ Args: Pick<BoardCardSignature['Args'], 'progress'> }> = <template>
  {{#let (partsOf @progress) as |parts|}}
    {{#if parts}}
      <div
        class='inlay-board-card-progress'
        data-test-inlay-board-card-progress
        data-done={{parts.done}}
        data-total={{parts.total}}
        aria-hidden='true'
      >
        {{#each parts.each as |done|}}
          <span class='inlay-board-card-part' data-part={{partState done}}></span>
        {{/each}}
      </div>
    {{/if}}
  {{/let}}
</template>

/** The foot of the card: the status, the avatar of the person and the due date. */
const CardFoot: TOC<{
  Args: Pick<BoardCardSignature['Args'], 'status' | 'statusTone' | 'assignee' | 'due'>
}> = <template>
  <div class='inlay-board-card-foot'>
    {{#if @status}}
      <span
        class='inlay-board-card-status'
        data-test-inlay-board-card-status
        data-tone={{if @statusTone @statusTone 'neutral'}}
      >{{@status}}</span>
    {{/if}}
    {{#if @assignee}}
      <span
        class='inlay-board-card-avatar'
        data-test-inlay-board-card-assignee
        title={{@assignee.name}}
        style={{face @assignee.color}}
      >{{initialsOf @assignee.name}}</span>
    {{/if}}
    {{#if @due}}
      <span class='inlay-board-card-due' data-test-inlay-board-card-due>
        <svg
          aria-hidden='true'
          width='13'
          height='13'
          viewBox='0 0 24 24'
          fill='none'
          stroke='currentColor'
          stroke-width='2'
          stroke-linecap='round'
        ><rect x='3' y='5' width='18' height='16' rx='3'></rect><path
            d='M3 10h18M8 3v4M16 3v4'
          ></path></svg>{{@due}}</span>
    {{/if}}
  </div>
</template>

/** The dots that a person holds to move the card. */
const CardGrip: TOC<object> = <template>
  <span class='inlay-board-card-grip' aria-hidden='true'>
    <svg width='14' height='14' viewBox='0 0 24 24' fill='currentColor'><circle
        cx='9'
        cy='6'
        r='1.6'
      ></circle><circle cx='15' cy='6' r='1.6'></circle><circle
        cx='9'
        cy='12'
        r='1.6'
      ></circle><circle cx='15' cy='12' r='1.6'></circle><circle
        cx='9'
        cy='18'
        r='1.6'
      ></circle><circle cx='15' cy='18' r='1.6'></circle></svg>
  </span>
</template>

/**
 * The content of one card of a board: the tag chips, the title, a second line, the progress, and a
 * foot row with the status, the avatar of the assignee and the due date. Put it in the block of a `<LatticeBoard>`. The styles are in
 * `@inlay-ts/ember/board.css`.
 */
const BoardCard: TOC<BoardCardSignature> = <template>
  <div
    class='inlay-board-card'
    data-test-inlay-board-card
    data-state={{if @ring 'selected' 'idle'}}
    data-ring={{ringColor @ring}}
    data-selected={{if @selected 'true'}}
    data-dim={{if @dim 'true'}}
    style={{ringStyle @ring}}
    ...attributes
  >
    {{#if @ring}}
      <span class='inlay-board-card-ring' data-test-inlay-board-card-ring>{{@ringLabel}}</span>
    {{/if}}
    <CardTags @tags={{@tags}} />
    <div class='inlay-board-card-title' dir='auto' data-test-inlay-board-card-title>{{@title}}</div>
    {{#if @subtitle}}
      <div
        class='inlay-board-card-subtitle'
        dir='auto'
        data-test-inlay-board-card-subtitle
      >{{@subtitle}}</div>
    {{/if}}
    <CardProgress @progress={{@progress}} />
    {{#if (or @assignee @due @status)}}
      <CardFoot
        @status={{@status}}
        @statusTone={{@statusTone}}
        @assignee={{@assignee}}
        @due={{@due}}
      />
    {{/if}}
    {{! The mark of a card that a person can move. The card itself takes the keys. }}
    <CardGrip />
  </div>
</template>

export default BoardCard
