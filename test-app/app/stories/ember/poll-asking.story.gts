// The question before an edit deletes votes.
import { Poll as PollView, PollDraft } from '@inlay-ts/ember'
import { lunchPoll, people } from './poll-sample.ts'
import Surface from './surface.gts'

const poll = lunchPoll({ ben: 'tue' })
const awareness = people()
const draft = new PollDraft()
draft.edit(poll.state(), 1)

export const story = { name: 'Inlay/Poll/Edit with votes' }

export const template = <template>
  <Surface @title="Ana edits a poll that has votes.">
    <PollView @poll={{poll}} @user="ana" @awareness={{awareness}} @draft={{draft}} />
  </Surface>
</template>
