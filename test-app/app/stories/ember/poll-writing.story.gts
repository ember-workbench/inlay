// Joe writes a poll. No other person is here.
import { Poll as PollView, PollDraft } from '@inlay-ts/ember'
import { emptyPoll } from './poll-sample.ts'
import Surface from './surface.gts'

const poll = emptyPoll()
const draft = new PollDraft({ writing: true })

export const story = { name: 'Inlay/Poll/Writing' }

export const template = <template>
  <Surface @title="Joe writes a poll. No other person is here.">
    <PollView @poll={{poll}} @user="joe" @draft={{draft}} />
  </Surface>
</template>
