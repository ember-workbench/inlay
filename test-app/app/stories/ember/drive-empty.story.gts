// The Drive with no files.
import { Drive } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { KINDS, MemoryDrive } from './drive-fake.ts'

const drive = new MemoryDrive()
const open = () => undefined

export const story = { name: 'Inlay/Drive/Empty' }

export const template = <template>
  <Surface @title="The Drive with no files.">
    <Drive @drive={{drive}} @kinds={{KINDS}} @onOpen={{open}} @locale="en-US" @timeZone="UTC" />
  </Surface>
</template>
