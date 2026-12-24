// The stage form of a deck: Ben presents, and the deck shows the slide of Ben. It has no list of
// slides and no follow controls.
import { Slides } from '@inlay-ts/ember'
import { MemoryAwareness, MemoryMap, records } from '@inlay-ts/core'
import Surface from './surface.gts'

const slides = records(new MemoryMap())
slides.put({ id: 'intro', title: 'Intro' })
slides.put({ id: 'plan', title: 'Plan' })
slides.put({ id: 'ship', title: 'Ship' })

const awareness = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
awareness.peer('ben', {
  user: { id: 'ben', name: 'Ben', color: '#b91c1c' },
  view: { slide: 'plan' },
})

export const story = { name: 'Inlay/Slides/Stage' }

export const template = <template>
  <Surface @title="Ben presents the deck. The deck shows the slide of Ben, and it is view only.">
    <Slides
      @slides={{slides}}
      @label="Deck"
      @awareness={{awareness}}
      @presenter="ben"
      as |slide field title|
    >
      <p>The body of {{title}} is the Tiptap field {{field}}.</p>
    </Slides>
  </Surface>
</template>
