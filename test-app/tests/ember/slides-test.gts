import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render, settled } from '@ember/test-helpers'
import { tracked } from '@glimmer/tracking'
import { ember } from '@harnessed-ts/ember'
import { Slides } from '@inlay-ts/ember'
import type { SlidesControls } from '@inlay-ts/ember'
import { MemoryAwareness, MemoryMap, RecordHistory, records, setView } from '@inlay-ts/core'
import type { DocRecord, JsonValue } from '@inlay-ts/core'
import { testId } from '@harnessed-ts/core'
import { InlayHarness, SlidesHarness } from '@inlay-ts/test-support'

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

/** A field of the app on a slide, as text. */
const noteOf = (slide: DocRecord) => (typeof slide['note'] === 'string' ? slide['note'] : '')

/** The calls that a deck made to the app, as one text on the page. */
class Calls {
  @tracked text = ''
  add(call: string) {
    this.text = this.text ? `${this.text}, ${call}` : call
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

  test('the menu of a slide moves it, copies it with its body, and deletes it', async function () {
    const { slides, awareness } = deck('Intro', 'Plan', 'Ship')
    const calls = new Calls()
    const copyBody = (from: string) => calls.add(`copy ${from}`)
    const onDelete = (title: string) => calls.add(`deleted ${title}`)
    await render(
      <template>
        <Slides
          @slides={{slides}}
          @label="Deck"
          @awareness={{awareness}}
          @copyBody={{copyBody}}
          @onDelete={{onDelete}}
          as |slide field title|
        >
          {{title}}:
          {{noteOf slide}}
        </Slides>
        <p data-test-calls>{{calls.text}}</p>
      </template>,
    )
    const view = new SlidesHarness(ember())
    await view.openMenu('Intro')
    await view.actions.should.deep.equal(['Duplicate', 'Move down', 'Delete'])
    await view.act('Plan', 'Move up')
    await view.titles.should.deep.equal(['Plan', 'Intro', 'Ship'])

    // The copy is after the slide, and the deck shows it.
    slides.setField('intro', 'note', 'A field of the app')
    await view.act('Intro', 'Duplicate')
    await view.titles.should.deep.equal(['Plan', 'Intro', 'Intro', 'Ship'])
    await view.place.should.deep.equal({ slide: 3, of: 4 })
    await view.body.should.equal('Intro: A field of the app')

    // The next slide shows after a delete. After the last slide, the one before it.
    await view.act('Plan', 'Delete')
    await view.choose('Ship')
    await view.act('Ship', 'Delete')
    await view.titles.should.deep.equal(['Intro', 'Intro'])
    await view.place.should.deep.equal({ slide: 2, of: 2 })
    await InlayHarness.at(ember(), testId('calls')).text.should.equal(
      'copy slide:intro, deleted Plan, deleted Ship',
    )
  })

  test('the Delete key deletes a slide, and one undo of the person gives it back', async function () {
    const map = new MemoryMap()
    const history = new RecordHistory(map)
    const slides = records(history.map)
    for (const title of ['Intro', 'Plan']) slides.put({ id: title.toLowerCase(), title })
    slides.setField('plan', 'title', 'The plan')
    await render(
      <template><Slides @slides={{slides}} @label="Deck" @history={{history}} /></template>,
    )
    const view = new SlidesHarness(ember())
    await view.press('The plan', 'Delete')
    await view.titles.should.deep.equal(['Intro'])
    history.undo()
    await settled()
    await view.titles.should.deep.equal(['Intro', 'The plan'])
    // With no function that copies the body, there is no Duplicate.
    await view.openMenu('Intro')
    await view.actions.should.deep.equal(['Move down', 'Delete'])
  })

  test('a read-only deck has no menus, and its keys change nothing', async function () {
    const { slides } = deck('Intro', 'Plan')
    await render(
      <template><Slides @slides={{slides}} @label="Deck" @readOnly={{true}} /></template>,
    )
    const view = new SlidesHarness(ember())
    await view.editable.should.equal(false)
    await view.press('Plan', 'Alt+ArrowUp')
    await view.press('Plan', 'Delete')
    await view.titles.should.deep.equal(['Intro', 'Plan'])
  })

  test('the app shows a slide with the controls of the deck, and draws its own pictures', async function () {
    const { slides, awareness } = deck('Intro', 'Plan')
    let controls: SlidesControls | undefined
    const take = (given: SlidesControls) => (controls = given)
    await render(
      <template>
        <Slides @slides={{slides}} @label="Deck" @awareness={{awareness}} @onReady={{take}}>
          <:thumbnail as |slide field|>{{field}}</:thumbnail>
          <:default as |slide field title|>{{title}}</:default>
        </Slides>
      </template>,
    )
    const view = new SlidesHarness(ember())
    await view.titles.should.deep.equal(['Intro', 'Plan'])
    await view.text.should.contain('slide:plan')
    controls?.choose('plan')
    await settled()
    await view.current.should.equal('Plan')
    await view.body.should.equal('Plan')
  })
})
