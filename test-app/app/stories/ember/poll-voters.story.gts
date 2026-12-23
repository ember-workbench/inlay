// A poll in a call: the rows show who voted.
import { Poll as PollView } from '@inlay-ts/ember'
import { lunchPoll, people } from './poll-sample.ts'
import Surface from './surface.gts'

const poll = lunchPoll({ ana: 'tue', ben: 'tue' })
const awareness = people()

export const story = { name: 'Inlay/Poll/In a call' }

export const template = <template>
  <Surface @title="A poll in a call. The poll waits for Chidi.">
    <PollView @poll={{poll}} @user="ana" @awareness={{awareness}} @showVoters={{true}} />
  </Surface>
</template>
