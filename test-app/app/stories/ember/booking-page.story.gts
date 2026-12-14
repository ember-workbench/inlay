// The public booking page with open times on two days. The visitor is in Berlin, and the page is
// in New York.
import { BookingPage } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { storyClient, storyNow } from './booking-client.ts'

const client = storyClient()

export const story = { name: 'Inlay/BookingPage/Open' }

export const template = <template>
  <Surface @title="A booking page with open times on two days. The visitor is in Berlin.">
    <BookingPage
      @client={{client}}
      @pageId="intro"
      @visitorTimeZone="Europe/Berlin"
      @locale="en-US"
      @now={{storyNow}}
    />
  </Surface>
</template>
