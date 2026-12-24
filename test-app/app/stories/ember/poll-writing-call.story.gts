// Joe writes a poll in a call.
import { Poll as PollView } from '@inlay-ts/ember'
import { emptyPoll, lunchDraft, people } from './poll-sample.ts'
import Surface from './surface.gts'

const poll = emptyPoll()
const awareness = people()
const draft = lunchDraft()
const announce = () => {}

export const story = { name: 'Inlay/Poll/Writing in a call' }

export const template = <template>
  <Surface @title="Joe writes a poll in a call.">
    <PollView
      @poll={{poll}}
      @user="joe"
      @awareness={{awareness}}
      @showVoters={{true}}
      @draft={{draft}}
      @onAnnounce={{announce}}
    />
  </Surface>
</template>
