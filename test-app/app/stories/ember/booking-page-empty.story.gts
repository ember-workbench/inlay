// The public booking page when the page has no open times.
import { BookingPage } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { storyClient, storyNow } from './booking-client.ts'

const client = storyClient([])

export const story = { name: 'Inlay/BookingPage/No open times' }

export const template = <template>
  <Surface @title="A booking page with no open times.">
    <BookingPage
      @client={{client}}
      @pageId="intro"
      @visitorTimeZone="America/New_York"
      @locale="en-US"
      @now={{storyNow}}
    />
  </Surface>
</template>
