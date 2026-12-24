// A read-only poll, as the audience of a presentation sees it. Ben voted for Tuesday.
import { Poll as PollView } from '@inlay-ts/ember'
import { MemoryMap, Poll } from '@inlay-ts/core'
import type { RecordMap } from '@inlay-ts/core'
import Surface from './surface.gts'

const maps = new Map<string, RecordMap>()
const poll = new Poll({
  map: name => {
    const map = maps.get(name) ?? new MemoryMap()
    maps.set(name, map)
    return map
  },
})
poll.setup('Which day for lunch?', [
  { id: 'tue', label: 'Tuesday' },
  { id: 'thu', label: 'Thursday' },
])
poll.vote('ben', 'tue')

export const story = { name: 'Inlay/Poll/Read-only' }

export const template = <template>
  <Surface @title="A read-only poll. A person sees the votes, and cannot vote, close or open it.">
    <PollView @poll={{poll}} @user="ana" @readOnly={{true}} />
  </Surface>
</template>
