// The meeting setup page of the design: the answers of the design, and the Acme Legal logo file.
import { MeetingSetup } from '@inlay-ts/ember'
import { designSetup, SETUP_LIBRARY } from './setup-fakes.ts'

const { draft, agent } = designSetup('acme')

export const story = { name: 'Inlay/Meeting/Setup, Acme Legal' }

export const template = <template>
  <MeetingSetup
    @draft={{draft}}
    @agent={{agent}}
    @library={{SETUP_LIBRARY}}
    @sample="acme"
    @hostName="Ana Lima"
  />
</template>
