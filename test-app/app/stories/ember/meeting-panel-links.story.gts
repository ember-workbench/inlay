// The chat of the panel with links: each web address is a link, and the first link of a message
// has a preview card. The previews of this story are in the story: it asks no server.
import { MeetingPanel } from '@inlay-ts/ember'
import type { Unfurl } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { memoryMeeting } from './meeting-fakes.ts'

const NOW = 1_800_000_000_000
const now = () => NOW
const meeting = memoryMeeting()
meeting.say({
  id: 'm1',
  user: 'ben',
  name: 'Ben Okafor',
  text: 'The stories are at https://ember-workbench.dev/jig/ now.',
  at: NOW - 60_000,
})
meeting.say({
  id: 'm2',
  user: 'ana',
  name: 'Ana Lima',
  text: 'Thanks. The notes: www.example.com/notes (no preview).',
  at: NOW - 50_000,
})

const PREVIEWS: Record<string, unknown> = {
  'https://ember-workbench.dev/jig/': {
    url: 'https://ember-workbench.dev/jig/',
    title: 'Jig: stories for Ember components',
    description:
      'Write a story for each state of a component, see it in the browser, and run it as a test.',
    image: 'https://ember-workbench.dev/jig/social-card.png',
    site: 'Ember Workbench',
  },
}
const unfurl: Unfurl = url => Promise.resolve(PREVIEWS[url] ?? null)

export const story = { name: 'Inlay/Meeting/Panel, chat with links' }

export const template = <template>
  <Surface @title="The chat of Ana: a link with a preview card, and a link with no preview.">
    <MeetingPanel
      @meeting={{meeting}}
      @user="ana"
      @name="Ana Lima"
      @now={{now}}
      @unfurl={{unfurl}}
    />
  </Surface>
</template>
