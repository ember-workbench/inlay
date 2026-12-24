// The card of a board: with tags, an assignee and a due date; with only a title; and with the
// ring and the name tag of a person who selects it.
import { BoardCard } from '@inlay-ts/ember'
import Surface from './surface.gts'

const TAGS = [
  { name: 'Site', color: '#d97706' },
  { name: 'Q/A', color: '#059669' },
]
const RELAY = [{ name: 'Relay', color: '#7c3aed' }]
const JO = { name: 'Jo Grant', color: '#2563eb' }
const MARA = { name: 'Mara Kim', color: '#7c3aed' }

export const story = { name: 'Inlay/BoardCard/Cards' }

export const template = <template>
  <Surface @title="A card with each field, a card with only a title, and a card that Mara selects.">
    <div class="inlay-board" style="display: grid; gap: 16px; max-width: 280px; overflow: visible">
      <BoardCard
        @title="Pickup and put-down motion for cards"
        @tags={{TAGS}}
        @assignee={{JO}}
        @due="Dec 23"
      />
      <BoardCard @title="Decide the limit of cards in one lane" />
      <BoardCard
        @title="Show the cursor of each peer on the board"
        @tags={{RELAY}}
        @assignee={{MARA}}
        @due="Dec 29"
        @ring="#7c3aed"
        @ringLabel="Mara"
      />
    </div>
  </Surface>
</template>
