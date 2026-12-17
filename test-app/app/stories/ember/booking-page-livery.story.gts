// The public booking page with the livery of a host (DEC-9): German texts, a green accent, a
// small radius and a serif font. It shows no Inlay brand.
import { BookingPage } from '@inlay-ts/ember'
import type { BookingTexts } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { storyClient, storyNow } from './booking-client.ts'

const client = storyClient()

const texts: Partial<BookingTexts> = {
  loading: 'Die freien Zeiten werden geladen.',
  timesIn: 'Die Zeiten sind in {zone}.',
  usePageZone: 'Zeiten in {zone} zeigen',
  dayPicker: 'Tag',
  slotPicker: 'Uhrzeit',
  formTitle: 'Ihre Angaben',
  name: 'Name',
  email: 'E-Mail',
  note: 'Nachricht (freiwillig)',
  submit: 'Termin buchen',
  brand: 'Acme Termine',
}

export const story = { name: 'Inlay/BookingPage/Livery of a host' }

export const template = <template>
  <Surface @title="A booking page with the texts, the colour, the radius and the font of a host.">
    <div
      style="--inlay-booking-accent: rgb(10, 80, 40); --inlay-booking-accent-foreground: rgb(255, 255, 255); --inlay-booking-radius: 2px; --inlay-booking-font: Georgia, serif"
    >
      <BookingPage
        @client={{client}}
        @pageId="intro"
        @visitorTimeZone="Europe/Berlin"
        @locale="de-DE"
        @now={{storyNow}}
        @texts={{texts}}
      />
    </div>
  </Surface>
</template>
