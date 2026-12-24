// A poll in a call. It waits for Lee and Mo.
import { Poll as PollView } from '@inlay-ts/ember'
import { lunchPoll, people } from './poll-sample.ts'
import Surface from './surface.gts'

const poll = lunchPoll()
const awareness = people()

export const story = { name: 'Inlay/Poll/In a call' }

export const template = <template>
  <Surface @title="A poll in a call. It waits for Lee and Mo.">
    <PollView @poll={{poll}} @user="joe" @awareness={{awareness}} @showVoters={{true}} />
  </Surface>
</template>
