import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render, settled } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { Slides } from '@inlay-ts/ember'
import { MemoryAwareness, MemoryMap, records, setView } from '@inlay-ts/core'
import type { JsonValue } from '@inlay-ts/core'
import { testId } from '@harnessed-ts/core'
import { SlidesHarness } from '@inlay-ts/test-support'

const ben = { id: 'ben', name: 'Ben', color: '#b91c1c' }

/** A deck with the slides `titles`. The id of each slide is its title in lower case. */
function deck(...titles: string[]) {
  const slides = records(new MemoryMap())
  for (const title of titles) slides.put({ id: title.toLowerCase(), title })
  const awareness = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
  return { slides, awareness }
}

/**
 * An awareness that tells a change only when a local value changes, as the awareness of Yjs does:
 * a write of the same value tells nothing. `MemoryAwareness` tells each write.
 */
class ChangeOnlyAwareness extends MemoryAwareness {
  override setLocalStateField(field: string, value: JsonValue): void {
    const local = this.getStates().get(this.clientId)
    if (JSON.stringify(local?.[field]) === JSON.stringify(value)) return
    super.setLocalStateField(field, value)
  }
}

module('Ember | <Inlay::Slides>', function (hooks) {
  setupRenderingTest(hooks)

  test('shows the slides in order, and gives the block the field of the slide (FR-7)', async function () {
    const { slides, awareness } = deck('Intro', 'Plan', 'Ship')
    await render(
      <template>
        <Slides @slides={{slides}} @label="Deck" @awareness={{awareness}} as |slide field title|>
          {{title}}
          in
          {{field}}
        </Slides>
      </template>,
    )
    const view = new SlidesHarness(ember())
    await view.titles.should.deep.equal(['Intro', 'Plan', 'Ship'])
    await view.current.should.equal('Intro')
    await view.body.should.equal('Intro in slide:intro')
    await view.choose('Ship')
    await view.current.should.equal('Ship')
    await view.body.should.equal('Ship in slide:ship')
  })

  test('Alt+ArrowUp and Alt+ArrowDown move a slide, and a remote move shows', async function () {
    const { slides, awareness } = deck('Intro', 'Plan', 'Ship')
    await render(
      <template><Slides @slides={{slides}} @label="Deck" @awareness={{awareness}} /></template>,
    )
    const view = new SlidesHarness(ember())
    await view.press('Ship', 'Alt+ArrowUp')
    await view.titles.should.deep.equal(['Intro', 'Ship', 'Plan'])
    await view.press('Intro', 'Alt+ArrowDown')
    await view.titles.should.deep.equal(['Ship', 'Intro', 'Plan'])
    slides.move('plan', { before: 'ship' }, 'remote')
    await settled()
    await view.titles.should.deep.equal(['Plan', 'Ship', 'Intro'])
  })

  test('follows the slide of a person, until the user changes slide (FR-11)', async function () {
    const { slides, awareness } = deck('Intro', 'Plan', 'Ship')
    awareness.peer('c2', { user: ben, view: { slide: 'plan' } })
    await render(
      <template><Slides @slides={{slides}} @label="Deck" @awareness={{awareness}} /></template>,
    )
    const view = new SlidesHarness(ember())
    await view.state.should.equal('idle')
    await view.people.should.deep.equal(['Ben'])
    await view.follow('Ben')
    await view.state.should.equal('following')
    await view.status.should.equal('Following Ben')
    await view.current.should.equal('Plan')
    awareness.peer('c2', { user: ben, view: { slide: 'ship' } })
    await settled()
    await view.current.should.equal('Ship')
    await view.choose('Intro')
    await view.state.should.equal('idle')
    await view.current.should.equal('Intro')
    awareness.peer('c2', { user: ben, view: { slide: 'plan' } })
    await settled()
    await view.current.should.equal('Intro')
  })

  test('stops follow when the person leaves, or when the user stops it', async function () {
    const { slides, awareness } = deck('Intro', 'Plan')
    awareness.peer('c2', { user: ben, view: { slide: 'plan' } })
    await render(
      <template><Slides @slides={{slides}} @label="Deck" @awareness={{awareness}} /></template>,
    )
    const view = new SlidesHarness(ember())
    await view.follow('Ben')
    awareness.leave('c2')
    await settled()
    await view.state.should.equal('idle')
    await view.current.should.equal('Plan')
    awareness.peer('c2', { user: ben, view: { slide: 'intro' } })
    await settled()
    await view.follow('Ben')
    await view.current.should.equal('Intro')
    await view.unfollow()
    await view.state.should.equal('idle')
  })

  test('writes its slide when it renders, and a follower writes the followed slide (review 10)', async function () {
    const { slides, awareness: ana } = deck('Intro', 'Plan', 'Ship')
    ana.peer('c2', { user: ben, view: { slide: 'ship' } })
    // Chi sees the state of Ana, so Chi can follow Ana.
    const chi = new MemoryAwareness({ id: 'chi', name: 'Chi', color: '#0f766e' })
    ana.onChange(() => chi.peer('ana', ana.getStates().get(ana.clientId)!))
    await render(
      <template>
        <Slides @slides={{slides}} @label="Ana" @awareness={{ana}} data-test-ana />
        <Slides @slides={{slides}} @label="Chi" @awareness={{chi}} data-test-chi />
      </template>,
    )
    const anaDeck = SlidesHarness.at(ember(), testId('ana'))
    const chiDeck = SlidesHarness.at(ember(), testId('chi'))
    await chiDeck.people.should.deep.equal(['Ana'])
    await chiDeck.follow('Ana')
    await chiDeck.current.should.equal('Intro')
    await anaDeck.follow('Ben')
    await chiDeck.current.should.equal('Ship')
    ana.peer('c2', { user: ben, view: { slide: 'plan' } })
    await settled()
    await chiDeck.current.should.equal('Plan')
  })

  test('two decks that see each other render, and each one sees the other (demos)', async function () {
    const { slides, awareness: ana } = deck('Intro', 'Plan')
    const chi = new MemoryAwareness({ id: 'chi', name: 'Chi', color: '#0f766e' })
    // The two local states go to each other at once, as `pipeAwareness` does in one page. A state
    // goes only when it changed, so the two copies do not send each other the same state again.
    const mirror = (from: MemoryAwareness, to: MemoryAwareness, id: string) =>
      from.onChange(() => {
        const state = from.getStates().get(from.clientId)!
        if (JSON.stringify(to.getStates().get(id)) !== JSON.stringify(state)) to.peer(id, state)
      })
    mirror(ana, chi, 'ana')
    mirror(chi, ana, 'chi')
    await render(
      <template>
        <Slides @slides={{slides}} @label="Ana" @awareness={{ana}} data-test-ana />
        <Slides @slides={{slides}} @label="Chi" @awareness={{chi}} data-test-chi />
      </template>,
    )
    await SlidesHarness.at(ember(), testId('ana')).people.should.deep.equal(['Chi'])
    await SlidesHarness.at(ember(), testId('chi')).people.should.deep.equal(['Ana'])
  })

  test('with a presenter, the deck shows the slide of the presenter, with no list and no follow control', async function () {
    const { slides } = deck('Intro', 'Plan', 'Ship')
    // The view of the user is on the first slide already, as on a page that showed the deck
    // before its stage: the first write of the deck is the same, so it tells no change.
    const awareness = new ChangeOnlyAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    setView(awareness, { slide: 'intro' })
    awareness.peer('c2', { user: ben, view: { slide: 'plan' } })
    await render(
      <template>
        <Slides
          @slides={{slides}}
          @label="Deck"
          @awareness={{awareness}}
          @presenter="ben"
          as |slide field title|
        >
          {{title}}
        </Slides>
      </template>,
    )
    const view = new SlidesHarness(ember())
    await view.state.should.equal('following')
    await view.body.should.equal('Plan')
    await view.hasList.should.equal(false)
    await view.people.should.deep.equal([])
    await view.place.should.deep.equal({ slide: 2, of: 3 })
    awareness.peer('c2', { user: ben, view: { slide: 'ship' } })
    await settled()
    await view.body.should.equal('Ship')
    await view.place.should.deep.equal({ slide: 3, of: 3 })
  })

  test('with a presenter who is not in the document yet, the deck shows the first slide, then follows', async function () {
    const { slides, awareness } = deck('Intro', 'Plan', 'Ship')
    await render(
      <template>
        <Slides
          @slides={{slides}}
          @label="Deck"
          @awareness={{awareness}}
          @presenter="ben"
          as |slide field title|
        >
          {{title}}
        </Slides>
      </template>,
    )
    const view = new SlidesHarness(ember())
    await view.body.should.equal('Intro')
    awareness.peer('c2', { user: ben, view: { slide: 'plan' } })
    await settled()
    await view.state.should.equal('following')
    await view.body.should.equal('Plan')
  })

  test('with no follow controls, the deck has its list but no "Follow" button', async function () {
    const { slides, awareness } = deck('Intro', 'Plan')
    awareness.peer('c2', { user: ben, view: { slide: 'plan' } })
    await render(
      <template>
        <Slides
          @slides={{slides}}
          @label="Deck"
          @awareness={{awareness}}
          @followControls={{false}}
        />
      </template>,
    )
    const view = new SlidesHarness(ember())
    await view.titles.should.deep.equal(['Intro', 'Plan'])
    await view.hasList.should.equal(true)
    await view.people.should.deep.equal([])
  })
})
