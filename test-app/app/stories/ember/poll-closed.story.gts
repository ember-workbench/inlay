// A closed poll with a winner.
import { Poll as PollView } from '@inlay-ts/ember'
import { lunchPoll, people } from './poll-sample.ts'
import Surface from './surface.gts'

const poll = lunchPoll({ ana: 'tue', ben: 'tue', chi: 'thu' })
poll.close()
const awareness = people()

export const story = { name: 'Inlay/Poll/Closed' }

export const template = <template>
  <Surface @title="A closed poll. Tuesday wins.">
    <PollView @poll={{poll}} @user="ana" @awareness={{awareness}} />
  </Surface>
</template>
