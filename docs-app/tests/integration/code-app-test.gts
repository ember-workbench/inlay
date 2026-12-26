// The Code app on two documents with no link: each person writes offline, and `sync` merges the
// two documents after the step, as when two people write at the same time.
import { module, test } from 'qunit'
import { render, settled } from '@ember/test-helpers'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { pipeAwareness, sync } from '@inlay-ts/conformance'
import { createDoc } from '@inlay-ts/core'
import { CodeFilesHarness, CodeHarness, InlayHarness } from '@inlay-ts/test-support'
import { setupRenderingTest } from 'docs-app/tests/helpers'
import { CodePane, seedCode } from '../../app/components/demo/simple.gts'

const ANA = [role('group', { name: 'Pane of Ana' })]
const BEN = [role('group', { name: 'Pane of Ben' })]
const filesOf = (pane: typeof ANA) => CodeFilesHarness.at(ember(), role('tablist'), pane)
const codeOf = (pane: typeof ANA) => CodeHarness.at(ember(), testId('inlay-code'), pane)
const buttonOf = (pane: typeof ANA, name: string) =>
  InlayHarness.at(ember(), role('button', { name }), pane)

/** Two panes of one code document. The people see each other, and `merge` syncs the documents. */
async function renderOffline(seed: (handle: DocHandle) => void = seedCode) {
  const engine = yjsEngine()
  const ana = engine.create()
  seed(ana)
  const ben = engine.load(ana.snapshot())
  ana.awareness.setLocalStateField('user', { id: 'ana', name: 'Ana Ferreira', color: '#8f5f14' })
  ben.awareness.setLocalStateField('user', { id: 'ben', name: 'Ben Okafor', color: '#35704d' })
  pipeAwareness(ana.awareness, ben.awareness)
  await render(
    <template>
      <div role='group' aria-label='Pane of Ana'><CodePane @handle={{ana}} @name='Ana' /></div>
      <div role='group' aria-label='Pane of Ben'><CodePane @handle={{ben}} @name='Ben' /></div>
    </template>,
  )
  return {
    ana,
    merge: async () => {
      sync(ana, ben)
      await settled()
    },
  }
}

module('Integration | the Code app', function (hooks) {
  setupRenderingTest(hooks)

  test('a document from before the files opens its two files, and a tab shows who is in it', async function () {
    await renderOffline()
    await filesOf(ANA).names.should.deep.equal(['main.js', 'math.js'])
    await codeOf(ANA).code.should.contain("import { subtract } from './math.js'")
    await filesOf(ANA).choose('math.js')
    await codeOf(ANA).code.should.contain('export function subtract(a, b) {')
    await filesOf(BEN).open.should.equal('main.js')
    await filesOf(BEN).people('math.js').should.deep.equal(['AF'])
    await filesOf(BEN).people('main.js').should.deep.equal([])
  })

  test('the stage has no tabs, and shows the file that the presenter has open', async function () {
    const engine = yjsEngine()
    const ana = engine.create()
    seedCode(ana)
    const audience = engine.load(ana.snapshot())
    ana.awareness.setLocalStateField('user', { id: 'ana', name: 'Ana Ferreira', color: '#8f5f14' })
    audience.awareness.setLocalStateField('user', {
      id: 'ben',
      name: 'Ben Okafor',
      color: '#35704d',
    })
    pipeAwareness(ana.awareness, audience.awareness)
    await render(
      <template>
        <div role='group' aria-label='Pane of Ana'><CodePane @handle={{ana}} @name='Ana' /></div>
        <div role='group' aria-label='Pane of Ben'>
          <CodePane @handle={{audience}} @name='Ben' @readOnly={{true}} />
        </div>
      </template>,
    )
    await codeOf(BEN).code.should.contain("import { subtract } from './math.js'")
    await filesOf(ANA).choose('math.js')
    await codeOf(BEN).code.should.contain('export function subtract(a, b) {')
    await InlayHarness.at(ember(), role('tab'), BEN).self.count.should.equal(0)
    await InlayHarness.at(ember(), role('button'), BEN).self.count.should.equal(0)
    // The audience is not in a file for the others.
    await filesOf(ANA).people('math.js').should.deep.equal([])
  })

  test('two people who add a file at the same time each keep their file', async function () {
    const { merge } = await renderOffline()
    await buttonOf(ANA, 'New file').self.click()
    await filesOf(ANA).name('verify.js')
    await buttonOf(BEN, 'New file').self.click()
    await filesOf(BEN).name('restore.js')
    await merge()
    const names = await filesOf(ANA).names()
    if ([...names].sort().join() !== 'main.js,math.js,restore.js,verify.js')
      throw new Error(`The files are ${names.join()}.`)
    await filesOf(BEN).names.should.deep.equal(names)
    await filesOf(ANA).open.should.equal('verify.js')
    await filesOf(BEN).open.should.equal('restore.js')
  })

  test('a new name of a file shows for the other person, whose text stays', async function () {
    const { ana, merge } = await renderOffline()
    await filesOf(BEN).rename('restore.js')
    ana.text('code').insert(0, '// Ana\n')
    await merge()
    for (const pane of [ANA, BEN]) {
      await filesOf(pane).names.should.deep.equal(['restore.js', 'math.js'])
      await codeOf(pane).code.should.contain('// Ana')
    }
  })

  test('an empty document says how to start, and New file starts the first file', async function () {
    const { ana, merge } = await renderOffline(handle => void createDoc(handle, 'code'))
    const empty = InlayHarness.at(ember(), testId('doc-empty'), ANA)
    await empty.text.should.contain('No code yet')
    await filesOf(ANA).names.should.deep.equal(['untitled'])
    await InlayHarness.at(ember(), role('button', { name: 'New file' }), [
      ...ANA,
      testId('doc-empty'),
    ]).self.click()
    await filesOf(ANA).name('restore.js')
    await empty.should.be.absent()
    ana.text('code').insert(0, 'let a = 1')
    await merge()
    await filesOf(BEN).names.should.deep.equal(['restore.js'])
    await codeOf(BEN).code.should.equal('let a = 1')
  })
})
