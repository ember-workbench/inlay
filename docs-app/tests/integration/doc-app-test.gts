// The Docs app on two documents with no link: each person writes offline, and `sync` merges the
// two documents after the step, as when two people write at the same time.
import { module, test } from 'qunit'
import { render, settled, waitUntil } from '@ember/test-helpers'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import type { DocHandle, JsonValue } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { sync } from '@inlay-ts/conformance'
import { AppWindowHarness, InlayHarness, RichTextHarness } from '@inlay-ts/test-support'
import { setupRenderingTest } from 'docs-app/tests/helpers'
import { DocsPane } from '../../app/components/demo/docs.gts'
import { paragraph, writeRichText } from '../../app/components/demo/rich-text-state.ts'

const ANA = [role('group', { name: 'Pane of Ana' })]
const BEN = [role('group', { name: 'Pane of Ben' })]
const windowOf = (pane: typeof ANA) => AppWindowHarness.at(ember(), testId('demo-app-window'), pane)
const textOf = (pane: typeof ANA) => RichTextHarness.at(ember(), testId('demo-rich-text'), pane)
const commentsOf = (pane: typeof ANA) => InlayHarness.at(ember(), testId('demo-comments'), pane)

const seedLine = (handle: DocHandle) =>
  writeRichText(handle, 'default', { type: 'doc', content: [paragraph('Back in one hour.')] })

/** Two panes of one doc with no link. Gives the function that merges the two documents. */
async function renderOffline(seed: (handle: DocHandle) => void = seedLine) {
  const engine = yjsEngine()
  const ana = engine.create()
  seed(ana)
  const ben = engine.load(ana.snapshot())
  ana.awareness.setLocalStateField('user', { id: 'ana', name: 'Ana Ferreira', color: '#8f5f14' })
  ben.awareness.setLocalStateField('user', { id: 'ben', name: 'Ben Ito', color: '#35704d' })
  await render(
    <template>
      <div role='group' aria-label='Pane of Ana'><DocsPane @handle={{ana}} @name='Ana' /></div>
      <div role='group' aria-label='Pane of Ben'><DocsPane @handle={{ben}} @name='Ben' /></div>
    </template>,
  )
  for (const pane of [ANA, BEN])
    await waitUntil(async () => (await textOf(pane).state()) === 'ready')
  return async () => {
    sync(ana, ben)
    await settled()
  }
}

/** Selects all the text, and writes the comment `words` on it. */
async function comment(pane: typeof ANA, button: string, words: string) {
  await textOf(pane).click()
  await textOf(pane).press('Control+a')
  await windowOf(pane).press(button)
  await windowOf(pane).enter('New comment', words)
}

module('Integration | the Docs app', function (hooks) {
  setupRenderingTest(hooks)

  test('the comments open from a button, and the text has the full window before that', async function () {
    await renderOffline()
    await commentsOf(ANA).self.count.should.equal(0)
    await windowOf(ANA).press('Comment')
    await commentsOf(ANA).text.should.contain('No comments')
    await windowOf(ANA).press('Comment')
    await commentsOf(ANA).self.count.should.equal(0)
  })

  test('a comment of Ana marks its text for Ben, and Ben answers and resolves it', async function () {
    const merge = await renderOffline()
    await comment(ANA, 'Comment', 'Is that from the restore?')
    await textOf(ANA).marks.should.deep.equal(['Back in one hour.'])
    await merge()
    await textOf(BEN).marks.should.deep.equal(['Back in one hour.'])
    await windowOf(BEN).press('1 comment')
    await commentsOf(BEN).text.should.contain('Ana Ferreira')
    await commentsOf(BEN).text.should.contain('On “Back in one hour.”')
    await windowOf(BEN).press('Reply')
    await windowOf(BEN).enter('Reply to Ana Ferreira', 'From the page.')
    await merge()
    await commentsOf(ANA).text.should.contain('From the page.')
    await windowOf(BEN).press('Resolve')
    await merge()
    await commentsOf(ANA).text.should.contain('No comments')
    await textOf(ANA).marks.should.deep.equal([])
    // A resolved comment is not lost: Ana opens it again for the two people.
    await windowOf(ANA).press('Show 1 resolved')
    await windowOf(ANA).press('Open again')
    await merge()
    await commentsOf(BEN).text.should.contain('Is that from the restore?')
    await commentsOf(BEN).text.should.contain('From the page.')
  })

  test('two comments at the same time are two comments', async function () {
    const merge = await renderOffline()
    await comment(ANA, 'Comment', 'From Ana')
    await comment(BEN, 'Comment', 'From Ben')
    await merge()
    for (const pane of [ANA, BEN]) {
      await commentsOf(pane).text.should.contain('From Ana')
      await commentsOf(pane).text.should.contain('From Ben')
      await InlayHarness.at(
        ember(),
        role('button', { name: '2 comments' }),
        pane,
      ).self.count.should.equal(1)
    }
  })

  test('a comment of an older version shows with no mark, and a bad anchor of a peer marks nothing', async function () {
    await renderOffline(handle => {
      seedLine(handle)
      const comments = handle.map('demo:comments')
      comments.set('old', { id: 'old', name: 'Chi Pham', text: 'An old comment', at: 1 })
      const bad: { [key: string]: JsonValue } = { id: 'bad', name: 'X', text: 'Bad', at: 2 }
      comments.set('bad', { ...bad, from: { type: 7 }, to: 'here', color: 'url(x)', quote: 'q' })
      comments.set('none', 'not a comment')
    })
    await textOf(ANA).marks.should.deep.equal([])
    await windowOf(ANA).press('2 comments')
    await commentsOf(ANA).text.should.contain('An old comment')
  })

  test('an empty doc says how to start', async function () {
    await renderOffline(() => undefined)
    await InlayHarness.at(ember(), testId('doc-empty'), ANA).text.should.contain(
      'Nothing written yet',
    )
    await textOf(ANA).fill('The first line')
    await InlayHarness.at(ember(), testId('doc-empty'), ANA).self.count.should.equal(0)
  })
})
