// The meeting setup page with no agent: the host fills the form by hand. The draft has the
// meeting of the design, and the Acme Legal livery.
import { MeetingSetup } from '@inlay-ts/ember'
import { designSetup } from './setup-fakes.ts'

const { draft } = designSetup('acme')

export const story = { name: 'Inlay/Meeting/Setup, by hand' }

export const template = <template>
  <MeetingSetup @draft={{draft}} @sample="acme" @hostName="Ana Lima" />
</template>
