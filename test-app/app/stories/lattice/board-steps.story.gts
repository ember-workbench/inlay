// A board whose lanes are the steps of one process (`inlay-board-steps`): each lane title has an
// icon and a description, and a line goes from step to step. The cards have a second line, a
// status, and a bar with the parts that are done. Rui selects one card.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { LatticeBoard } from '@ember-lattice/ember'
import { BoardCard, BoardLaneHeader } from '@inlay-ts/ember'
import type { BoardCardPerson, BoardCardProgress, BoardCardTone } from '@inlay-ts/ember'
import Surface from '../ember/surface.gts'

interface Work {
  id: string
  step: string
  title: string
  customer: string
  status: string
  tone?: BoardCardTone
  parts?: BoardCardProgress
  person: BoardCardPerson
}

/** A plain icon: a square in the colour of the step. */
const icon = (color: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 52"><rect width="52" height="52" rx="12" fill="${color}"/></svg>`)}`

const STEPS = [
  { key: 'asked', label: 'Asked', from: 'From the customer', icon: icon('#d9534f') },
  { key: 'building', label: 'Building', from: 'Pull requests', icon: icon('#d97706') },
  { key: 'live', label: 'Live', from: 'Back to the customer', icon: icon('#059669') },
]
const MARA = { name: 'Mara Kim', color: '#6a3fc4' }
const JO = { name: 'Jo Grant', color: '#1f5fd0' }
const ALI = { name: 'Ali Ono', color: '#9a4a08' }
const RUI = { name: 'Rui Tan', color: '#b0195b' }

const SAMPLE: Work[] = [
  {
    id: 'w1',
    step: 'asked',
    title: 'Order status in chat',
    customer: 'Harbor Pantry',
    status: 'Asked Dec 22',
    person: MARA,
  },
  {
    id: 'w2',
    step: 'asked',
    title: 'Shared price list',
    customer: 'Fir Street Supply',
    status: 'Asked Dec 19',
    person: RUI,
  },
  {
    id: 'w3',
    step: 'building',
    title: 'Quote to invoice',
    customer: 'Harbor Pantry',
    status: '3 of 5 parts merged',
    parts: { done: 3, total: 5 },
    person: JO,
  },
  {
    id: 'w4',
    step: 'building',
    title: 'Customer login by text',
    customer: 'Northgate Dental',
    status: 'Needs a review',
    tone: 'attention',
    parts: { done: 1, total: 3 },
    person: ALI,
  },
  {
    id: 'w5',
    step: 'live',
    title: 'Weekly stock email',
    customer: 'Harbor Pantry',
    status: 'Customer told Dec 23',
    tone: 'good',
    person: MARA,
  },
]
const stepOf = (work: Work) => work.step
const titleOf = (work: Work) => work.title
const ringOf = (work: Work) => (work.id === 'w2' ? RUI.color : undefined)

class StepsBoard extends Component {
  @tracked items = SAMPLE

  move = (work: Work, step: string, index: number) => {
    const others = this.items.filter(item => item.id !== work.id)
    const next = others.filter(item => item.step === step)[index]
    const at = next ? others.indexOf(next) : others.length
    this.items = [...others.slice(0, at), { ...work, step }, ...others.slice(at)]
  }

  <template>
    <div class="inlay-board inlay-board-steps">
      <LatticeBoard
        @items={{this.items}}
        @label="Steps"
        @laneOf={{stepOf}}
        @onMove={{this.move}}
        @cardLabel={{titleOf}}
        @estimateSize={{132}}
        @dropPlace="gap"
        as |b|
      >
        {{#each STEPS key="key" as |step|}}
          <b.Lane @key={{step.key}} @label={{step.label}}>
            <:header as |title|>
              <BoardLaneHeader
                @label={{title.label}}
                @count={{title.count}}
                @icon={{step.icon}}
                @description={{step.from}}
              />
            </:header>
          </b.Lane>
        {{/each}}
        <b.Card as |work|>
          <BoardCard
            @title={{work.title}}
            @subtitle={{work.customer}}
            @progress={{work.parts}}
            @status={{work.status}}
            @statusTone={{work.tone}}
            @assignee={{work.person}}
            @ring={{ringOf work}}
            @ringLabel="Rui"
          />
        </b.Card>
      </LatticeBoard>
    </div>
  </template>
}

export const story = { name: 'Inlay/Board/Steps' }

export const template = <template>
  <Surface @title="A board of steps. Drag a card to a different step.">
    <StepsBoard />
  </Surface>
</template>
