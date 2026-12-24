// The title of a lane of a board: a status dot, the name, the count and the add button.
import { BoardLaneHeader } from '@inlay-ts/ember'
import Surface from './surface.gts'

const add = () => {}

export const story = { name: 'Inlay/BoardLaneHeader/Lane titles' }

export const template = <template>
  <Surface @title="A lane title with the add button, and a lane title with no button.">
    <div class="inlay-board" style="display: grid; gap: 12px; max-width: 280px">
      <div class="lt-board-lane-title" style="display: flex; align-items: center; gap: 8px">
        <BoardLaneHeader @label="In review" @count={{2}} @color="#d97706" @onAdd={{add}} />
      </div>
      <div class="lt-board-lane-title" style="display: flex; align-items: center; gap: 8px">
        <BoardLaneHeader @label="Done" @count={{0}} @color="#059669" />
      </div>
    </div>
  </Surface>
</template>
