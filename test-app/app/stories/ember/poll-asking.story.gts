// Joe edits a poll that has votes.
import { Poll as PollView, PollDraft } from '@inlay-ts/ember'
import { lunchPoll, people } from './poll-sample.ts'
import Surface from './surface.gts'

const poll = lunchPoll()
const awareness = people()
const draft = new PollDraft()
draft.edit(poll.state(), 4)

export const story = { name: 'Inlay/Poll/Edit with votes' }

export const template = <template>
  <Surface @title="Joe edits a poll that has votes.">
    <PollView @poll={{poll}} @user="joe" @awareness={{awareness}} @draft={{draft}} />
  </Surface>
</template>
