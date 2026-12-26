// The demos of the board and the map (work item I14). Each pane keeps
// the state that its component needs, as the stories of `test-app` do.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import type Owner from '@ember/owner'
import type { DocHandle } from '@dovetail-ts/crdt'
import { createDoc, openDoc } from '@inlay-ts/core'
import type { RecordMap } from '@inlay-ts/core'
import { board } from '@inlay-ts/lattice'
import type { Board, Card } from '@inlay-ts/lattice'
import { DEMO_MAP } from '../../demos/room.ts'
import { BoardAppPane } from './board-app.gts'
import { LANES, addCard, tagsOn } from './board-data.ts'
import BoardLanes from './board-lanes.gts'
import MapPane, { seedMap } from './map-app.gts'
import { streets } from './map-service.ts'
import DemoRoom from './room.gts'

interface PaneSignature {
  Args: {
    handle: DocHandle
    label: string
    /** True: the content shows, and a person cannot change it. The pane has no tools. */
    readOnly?: boolean
  }
}

// The meet page and the tests take the Board app from here.
export { BoardAppPane }

export function seedBoard(handle: DocHandle): void {
  createDoc(handle, 'board')
  handle.map(DEMO_MAP).set('title', 'Release board')
  const cards = board(openDoc(handle, 'board'), { lane: 'status' })
  cards.add({
    id: 'c1',
    title: 'Write the PRD',
    status: 'done',
    ...tagsOn('Docs'),
    assignee: 'Jo Grant',
    due: '2026-12-18',
  })
  cards.add({
    id: 'c2',
    title: 'Build the relay',
    status: 'doing',
    ...tagsOn('Relay'),
    assignee: 'Mara Kim',
    due: '2026-12-29',
  })
  cards.add({
    id: 'c3',
    title: 'Ship the demos',
    status: 'todo',
    ...tagsOn('Site', 'Q/A'),
    assignee: 'Ali Ono',
    due: '2027-01-08',
  })
  cards.add({
    id: 'c4',
    title: 'Record the demo video',
    status: 'todo',
    ...tagsOn('Site'),
    assignee: 'Rui Tan',
  })
  cards.add({
    id: 'c5',
    title: 'Write the release notes',
    status: 'todo',
    ...tagsOn('Docs'),
    assignee: 'Jo Grant',
    due: '2027-01-12',
  })
  cards.add({ id: 'c6', title: 'Choose the engines', status: 'done', assignee: 'Mara Kim' })
}

class BoardPane extends Component<PaneSignature> {
  readonly map: RecordMap
  readonly cards: Board
  @tracked items: Card[]

  constructor(owner: Owner, args: PaneSignature['Args']) {
    super(owner, args)
    this.map = openDoc(args.handle, 'board')
    this.cards = board(this.map, { lane: 'status' })
    this.items = this.cards.items()
    registerDestructor(
      this,
      this.cards.onChange(() => (this.items = this.cards.items())),
    )
  }

  add = (lane: string) => addCard(this.cards, lane)

  <template>
    <BoardLanes
      class='demo-pane-board'
      @cards={{this.cards}}
      @items={{this.items}}
      @label={{@label}}
      @lanes={{LANES}}
      @onAdd={{this.add}}
    />
  </template>
}

export const BoardDemo = <template>
  <DemoRoom @kind='board' @seed={{seedBoard}} as |handle name|>
    <BoardAppPane @handle={{handle}} @name={{name}} />
  </DemoRoom>
</template>

/** The board demo with no room controls: the live demo of the landing page (`guide/#hero`). */
export const HeroBoardDemo = <template>
  <DemoRoom @kind='board' @seed={{seedBoard}} @inPageOnly={{true}} as |handle name|>
    <BoardPane @handle={{handle}} @label='Board of {{name}}' />
  </DemoRoom>
</template>

export const MapDemo = <template>
  <DemoRoom @kind='map' @seed={{seedMap}} as |handle name|>
    <MapPane @handle={{handle}} @label='Map of {{name}}' @service={{streets}} />
  </DemoRoom>
</template>

export { MapPane, seedMap }
