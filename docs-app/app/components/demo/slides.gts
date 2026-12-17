// The demo of a deck: the Slides app of the office suite. Each slide is a record with a rank and
// a title. Its body is the Tiptap field `slide:<id>` (FR-7), so two people can type on one slide,
// and a move of a slide does not change its body. A person can follow the slide of another.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { Button, Icon } from '@ember-joinery/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { createDoc, openDoc, slideField } from '@inlay-ts/core'
import type { DocRecord, Records } from '@inlay-ts/core'
import { FollowMachine, Slides } from '@inlay-ts/ember'
import { DEMO_MAP } from '../../demos/room.ts'
import AppWindow from './app-window.gts'
import { PLUS } from './icons.ts'
import DemoRoom from './room.gts'
import { FormatToolbar, RichText } from './rich-text.gts'
import { bullets, paragraph, RichTextState, writeRichText } from './rich-text-state.ts'

const SLIDES_ENGINES = ['yjs'] as const

const SAMPLE = [
  {
    id: 'intro',
    title: 'Intro',
    body: [
      paragraph('Two people edit this deck at the same time.'),
      bullets('Type on a slide: the other window shows the text', 'Choose a slide in the list'),
    ],
  },
  {
    id: 'plan',
    title: 'Plan',
    body: [
      paragraph('Follow a person: your deck then shows the slide of that person.'),
      bullets('Click Follow under the slide', 'Choose a slide again to stop'),
    ],
  },
  {
    id: 'ship',
    title: 'Ship',
    body: [
      paragraph('Click New slide to add a slide at the end of the deck.'),
      bullets('Alt+ArrowUp and Alt+ArrowDown move a slide'),
    ],
  },
]

export function seedSlides(handle: DocHandle): void {
  createDoc(handle, 'slides')
  handle.map(DEMO_MAP).set('title', 'Launch deck')
  const slides = openDoc(handle, 'slides')
  for (const { id, title, body } of SAMPLE) {
    slides.put({ id, title })
    writeRichText(handle, slideField(id), { type: 'doc', content: body })
  }
}

const titleOf = (slide: DocRecord) => (typeof slide['title'] === 'string' ? slide['title'] : '')

export class SlidesPane extends Component<{ Args: { handle: DocHandle; name: string } }> {
  readonly follow = new FollowMachine()
  readonly text = new RichTextState()
  readonly slides: Records
  @tracked count: number

  constructor(owner: Owner, args: { handle: DocHandle; name: string }) {
    super(owner, args)
    this.slides = openDoc(args.handle, 'slides')
    this.count = this.slides.children(null).length
    registerDestructor(
      this,
      this.slides.onChange(() => (this.count = this.slides.children(null).length)),
    )
  }

  get status(): string {
    return this.count === 1 ? '1 slide' : `${this.count} slides`
  }

  /** Adds a slide at the end, with a title and an empty body. */
  addSlide = () => {
    const ids = new Set(this.slides.all().map(slide => slide.id))
    let number = this.slides.children(null).length + 1
    while (ids.has(`slide-${number}`)) number++
    const id = `slide-${number}`
    const last = this.slides.children(null).at(-1)
    this.slides.put({ id, title: `Slide ${number}` }, last ? { after: last.id } : {})
    writeRichText(this.args.handle, slideField(id), {
      type: 'doc',
      content: [{ type: 'paragraph' }],
    })
  }

  rename = (slide: DocRecord, event: Event) => {
    this.slides.patch(slide.id, { title: (event.target as HTMLInputElement).value })
  }

  <template>
    <AppWindow @app='Slides' @handle={{@handle}} @status={{this.status}}>
      <:toolbar>
        <div class='demo-slides-tools'>
          <Button @variant='ghost' @size='sm' {{on 'click' this.addSlide}}>
            <Icon @icon={{PLUS}} @size={{16}} />
            New slide
          </Button>
          <FormatToolbar @state={{this.text}} @label='Format of {{@name}}' />
        </div>
      </:toolbar>
      <:default>
        <Slides
          class='demo-deck'
          @slides={{this.slides}}
          @label='Deck of {{@name}}'
          @awareness={{@handle.awareness}}
          @follow={{this.follow}}
          as |slide field|
        >
          <div class='demo-slide'>
            <input
              class='demo-slide-title'
              aria-label='Slide title'
              value={{titleOf slide}}
              {{on 'input' (fn this.rename slide)}}
            />
            <RichText
              @state={{this.text}}
              @handle={{@handle}}
              @field={{field}}
              @label='Slide of {{@name}}'
            />
          </div>
        </Slides>
      </:default>
    </AppWindow>
  </template>
}

export const SlidesDemo = <template>
  <DemoRoom @kind='slides' @seed={{seedSlides}} @engines={{SLIDES_ENGINES}} as |handle name|>
    <SlidesPane @handle={{handle}} @name={{name}} />
  </DemoRoom>
</template>
