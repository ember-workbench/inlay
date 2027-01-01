import type { TOC } from '@ember/component/template-only'
import { on } from '@ember/modifier'
import { htmlSafe } from '@ember/template'
import { Button } from '@ember-joinery/ember'
import { safeColor } from '../../board.ts'
import '../../board.css'

export interface BoardLaneHeaderSignature {
  Args: {
    /** The name of the lane. */
    label: string
    /** The number of cards in the lane. */
    count: number
    /** The colour of the status dot (a hex colour). With no `@color`, the title has no dot. */
    color?: string
    /** The address of an icon at the start of the title. It is only a picture: it has no text. */
    icon?: string
    /** A second line under the name, for example where the cards of the lane come from. */
    description?: string
    /** Called when the person clicks the add button. With no `@onAdd`, the header has no button. */
    onAdd?: () => unknown
  }
}

/** The colour is a hex colour (`safeColor` checks it), so it is safe in a style. */
const dot = (color: string) => htmlSafe(`background: ${safeColor(color)}`)

/**
 * The content of the title of a lane: the name, the count, the add button and, when you give them,
 * a status dot, an icon and a description. Put it in the `<:header>` block of a `<b.Lane>` of a `<LatticeBoard>`. The styles are in
 * `@inlay-ts/ember/board.css`. The element around the parts has no box (`display: contents`), so
 * the parts are in the row of the lane title. `BoardLaneHeaderHarness` finds that element.
 */
const BoardLaneHeader: TOC<BoardLaneHeaderSignature> = <template>
  <span class='inlay-board-lane-header' data-test-inlay-board-lane-header>
    {{#if @color}}
      <span class='inlay-board-lane-dot' aria-hidden='true' style={{dot @color}}></span>
    {{/if}}
    {{#if @icon}}
      <img
        class='inlay-board-lane-icon'
        data-test-inlay-board-lane-icon
        src={{@icon}}
        alt=''
        draggable='false'
      />
    {{/if}}
    <span class='inlay-board-lane-text' data-described={{if @description 'true'}}>
      <span class='inlay-board-lane-name' data-test-inlay-board-lane-name>{{@label}}</span>
      <span class='inlay-board-lane-count' data-test-inlay-board-lane-count>{{@count}}</span>
      {{#if @description}}
        <span
          class='inlay-board-lane-description'
          data-test-inlay-board-lane-description
        >{{@description}}</span>
      {{/if}}
    </span>
    {{#if @onAdd}}
      <Button
        class='inlay-board-lane-add'
        @variant='ghost'
        @size='icon-sm'
        aria-label='Add a card to {{@label}}'
        {{on 'click' @onAdd}}
      >
        <svg
          aria-hidden='true'
          width='14'
          height='14'
          viewBox='0 0 24 24'
          fill='none'
          stroke='currentColor'
          stroke-width='2.2'
          stroke-linecap='round'
        ><path d='M12 5v14M5 12h14'></path></svg>
      </Button>
    {{/if}}
  </span>
</template>

export default BoardLaneHeader
