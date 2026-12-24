// A read-only outline, as the audience of a presentation sees it.
import { Outline } from '@inlay-ts/ember'
import { MemoryMap, records } from '@inlay-ts/core'
import Surface from './surface.gts'

const items = records(new MemoryMap())
items.put({ id: 'plan', title: 'Plan the release' })
items.put({ id: 'prd', title: 'Write the PRD' }, { parent: 'plan' })
items.put({ id: 'build', title: 'Build the outline' })
items.put({ id: 'ship', title: 'Ship it' })

export const story = { name: 'Inlay/Outline/Read-only' }

export const template = <template>
  <Surface
    @title="A read-only outline. The arrows move the focus. Tab and Alt+arrow do not move an item."
  >
    <Outline @records={{items}} @label="Release plan" @readOnly={{true}} />
  </Surface>
</template>
