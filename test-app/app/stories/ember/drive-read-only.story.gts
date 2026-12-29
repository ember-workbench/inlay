// The Drive of a person who can only read.
import { Drive } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { KINDS, sampleDrive } from './drive-fake.ts'

const drive = sampleDrive()
const open = () => undefined

export const story = { name: 'Inlay/Drive/Read only' }

export const template = <template>
  <Surface @title="The Drive of a person who can only read.">
    <Drive
      @drive={{drive}}
      @kinds={{KINDS}}
      @onOpen={{open}}
      @readOnly={{true}}
      @locale="en-US"
      @timeZone="UTC"
    />
  </Surface>
</template>
