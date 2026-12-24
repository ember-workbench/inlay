// Joe asked, and voted for Tuesday. The results show.
import { Poll as PollView } from '@inlay-ts/ember'
import { lunchPoll, people } from './poll-sample.ts'
import Surface from './surface.gts'

const poll = lunchPoll()
const awareness = people()

export const story = { name: 'Inlay/Poll/Voted' }

export const template = <template>
  <Surface @title="Joe asked, and voted for Tuesday. The results show.">
    <PollView @poll={{poll}} @user="joe" @awareness={{awareness}} />
  </Surface>
</template>
