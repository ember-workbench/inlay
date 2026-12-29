// The Drive with folders and documents.
import { Drive } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { KINDS, sampleDrive } from './drive-fake.ts'

const drive = sampleDrive()
const open = () => undefined

export const story = { name: 'Inlay/Drive' }

export const template = <template>
  <Surface @title="The Drive with folders and documents.">
    <Drive @drive={{drive}} @kinds={{KINDS}} @onOpen={{open}} @locale="en-US" @timeZone="UTC" />
  </Surface>
</template>
