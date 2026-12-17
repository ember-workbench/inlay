// The meeting setup page with the default livery: the answers of the design, and no colours.
import { MeetingSetup } from '@inlay-ts/ember'
import { designSetup, SETUP_LIBRARY } from './setup-fakes.ts'

const { draft, agent } = designSetup('default')

export const story = { name: 'Inlay/Meeting/Setup' }

export const template = <template>
  <MeetingSetup
    @draft={{draft}}
    @agent={{agent}}
    @library={{SETUP_LIBRARY}}
    @sample="default"
    @hostName="Ana Lima"
  />
</template>
