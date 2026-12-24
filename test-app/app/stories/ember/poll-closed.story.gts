// A closed poll. Tuesday wins.
import { Poll as PollView } from '@inlay-ts/ember'
import { lunchPoll, people } from './poll-sample.ts'
import Surface from './surface.gts'

const poll = lunchPoll()
poll.close()
const awareness = people()

export const story = { name: 'Inlay/Poll/Closed' }

export const template = <template>
  <Surface @title="A closed poll. Tuesday wins.">
    <PollView @poll={{poll}} @user="joe" @awareness={{awareness}} />
  </Surface>
</template>
