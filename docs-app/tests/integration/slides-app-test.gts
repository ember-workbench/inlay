// The Slides app on two documents with no link: each person writes offline, and `sync` merges the
// two documents after the step, as when two people write at the same time.
import { module, test } from 'qunit'
import { render, settled } from '@ember/test-helpers'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { sync } from '@inlay-ts/conformance'
import { createDoc } from '@inlay-ts/core'
import {
  AppWindowHarness,
  InlayHarness,
  RichTextHarness,
  SlidesHarness,
} from '@inlay-ts/test-support'
import { setupRenderingTest } from 'docs-app/tests/helpers'
import { SlidesPane, seedSlides } from '../../app/components/demo/slides.gts'

const ANA = [role('group', { name: 'Pane of Ana' })]
const BEN = [role('group', { name: 'Pane of Ben' })]
const BOTH = [ANA, BEN]
const windowOf = (pane: typeof ANA) => AppWindowHarness.at(ember(), testId('demo-app-window'), pane)
const deckOf = (pane: typeof ANA) => SlidesHarness.at(ember(), testId('inlay-slides'), pane)
const textOf = (pane: typeof ANA) => RichTextHarness.at(ember(), testId('demo-rich-text'), pane)

/** Two panes of one deck with no link. Gives the function that merges the two documents. */
async function renderOffline(seed: (handle: DocHandle) => void = seedSlides) {
  const engine = yjsEngine()
  const ana = engine.create()
  seed(ana)
  const ben = engine.load(ana.snapshot())
  await render(
    <template>
      <div role='group' aria-label='Pane of Ana'><SlidesPane @handle={{ana}} @name='Ana' /></div>
      <div role='group' aria-label='Pane of Ben'><SlidesPane @handle={{ben}} @name='Ben' /></div>
    </template>,
  )
  return async () => {
    sync(ana, ben)
    await settled()
  }
}

module('Integration | the Slides app', function (hooks) {
  setupRenderingTest(hooks)

  test('Ana deletes a slide while Ben writes on it: the undo gives the slide back with the text of Ben', async function () {
    const merge = await renderOffline()
    await deckOf(BEN).choose('Plan')
    await textOf(BEN).fill('Ben writes here')
    await windowOf(BEN).fill('Slide title', 'The plan of Ben')
    await deckOf(ANA).act('Plan', 'Delete')
    // Ana looks at a different slide, so the delete does not change what she sees.
    await deckOf(ANA).current.should.equal('Intro')
    await merge()
    for (const pane of BOTH) await deckOf(pane).titles.should.deep.equal(['Intro', 'Ship'])

    await InlayHarness.at(ember(), role('group', { name: 'Deleted' }), ANA).text.should.contain(
      '“Plan” is deleted',
    )
    await InlayHarness.at(ember(), role('button', { name: 'Undo' }), [
      ...ANA,
      role('group', { name: 'Deleted' }),
    ]).self.click()
    await merge()
    for (const pane of BOTH) {
      await deckOf(pane).titles.should.deep.equal(['Intro', 'The plan of Ben', 'Ship'])
      await deckOf(pane).choose('The plan of Ben')
      await textOf(pane).content.should.contain('Ben writes here')
    }
  })

  test('two people who add a slide at the same time each keep their slide', async function () {
    const merge = await renderOffline()
    await windowOf(ANA).press('New slide')
    await windowOf(BEN).press('New slide')
    await windowOf(BEN).fill('Slide title', 'The slide of Ben')
    await merge()
    const [ana, ben] = [await deckOf(ANA).titles(), await deckOf(BEN).titles()]
    if (ana.length !== 5) throw new Error(`The deck has ${ana.length} slides, and not 5.`)
    await deckOf(BEN).titles.should.deep.equal(ana)
    if (!ben.includes('Slide 4') || !ben.includes('The slide of Ben'))
      throw new Error('A new slide is lost.')
  })

  test('a copy of a slide has its text, and a change of the copy does not change the slide', async function () {
    const merge = await renderOffline()
    await deckOf(ANA).act('Intro', 'Duplicate')
    await textOf(ANA).content.should.contain('Two people edit this deck at the same time.')
    await textOf(ANA).fill('Only the copy')
    await merge()
    await deckOf(BEN).titles.should.deep.equal(['Intro', 'Intro', 'Plan', 'Ship'])
    await textOf(BEN).content.should.contain('Two people edit this deck at the same time.')
  })

  test('Undo in the tools takes back the last change of Ana, and not the change of Ben', async function () {
    const merge = await renderOffline()
    await deckOf(ANA).act('Ship', 'Move up')
    await deckOf(BEN).act('Plan', 'Delete')
    await merge()
    for (const pane of BOTH) await deckOf(pane).titles.should.deep.equal(['Intro', 'Ship'])
    await windowOf(ANA).press('Undo')
    await merge()
    for (const pane of BOTH) await deckOf(pane).titles.should.deep.equal(['Intro', 'Ship'])
  })

  test('an empty deck says how to start, and New slide opens the first slide', async function () {
    await renderOffline(handle => void createDoc(handle, 'slides'))
    const empty = InlayHarness.at(ember(), testId('doc-empty'), ANA)
    await empty.text.should.contain('No slides yet')
    await InlayHarness.at(ember(), role('button', { name: 'New slide' }), [
      ...ANA,
      testId('doc-empty'),
    ]).self.click()
    await deckOf(ANA).titles.should.deep.equal(['Slide 1'])
    await deckOf(ANA).act('Slide 1', 'Delete')
    await empty.text.should.contain('No slides yet')
  })
})
