// A poll with no question.
import { Poll as PollView } from '@inlay-ts/ember'
import { emptyPoll, people } from './poll-sample.ts'
import Surface from './surface.gts'

const poll = emptyPoll()
const awareness = people()

export const story = { name: 'Inlay/Poll/Empty' }

export const template = <template>
  <Surface @title="A poll with no question. Ana can write it.">
    <PollView @poll={{poll}} @user="ana" @awareness={{awareness}} />
  </Surface>
</template>
