// The form of a new poll.
import { Poll as PollView, PollDraft } from '@inlay-ts/ember'
import { emptyPoll, people } from './poll-sample.ts'
import Surface from './surface.gts'

const poll = emptyPoll()
const awareness = people()
const draft = new PollDraft({ writing: true })

export const story = { name: 'Inlay/Poll/Writing' }

export const template = <template>
  <Surface @title="Ana writes a poll. The others do not see the draft.">
    <PollView @poll={{poll}} @user="ana" @awareness={{awareness}} @draft={{draft}} />
  </Surface>
</template>
