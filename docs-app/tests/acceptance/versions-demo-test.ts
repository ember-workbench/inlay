import { module, test } from 'qunit'
import { setupApplicationTest } from 'docs-app/tests/helpers'
import { click, visit, waitUntil } from '@ember/test-helpers'
import Service from '@ember/service'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import {
  AppWindowHarness,
  InlayHarness,
  VersionsHarness,
  WhiteboardHarness,
} from '@inlay-ts/test-support'
import { a11yAudit } from 'ember-a11y-testing/test-support'

/** A note that "Add a note" adds: its text, then its author. */
const NEW_NOTE = 'A new note\n\n  Ana'

/** Kolay loads the prose of a page after the route, and the demo saves its first version after. */
const TIMEOUT = 15000

/** A page with no hash. */
class TestLocation extends Service {
  search = ''
  hash = ''
  href = 'https://ember-workbench.dev/inlay/guide/storage/demo'
  setHash(hash: string) {
    this.hash = hash
  }
  onHashChange() {
    return () => {}
  }
}

const versions = () => VersionsHarness.at(ember(), role('region', { name: 'Versions' }))
const whiteboard = () => WhiteboardHarness.at(ember(), role('application'))

/** Opens `url` and waits for the first version of the whiteboard. */
async function open(url: string) {
  await visit(url)
  await versions().self.waitFor('visible', { timeout: TIMEOUT })
  await versions().versions.should.deep.equal(['Version 1'])
}

/**
 * The storage demo (docs-app/app/components/demo/versions.gts): one whiteboard, saved with
 * `createStorage` of `@inlay-ts/storage` on a `MemoryTarget`, in the page.
 */
module('Acceptance | versions demo', function (hooks) {
  setupApplicationTest(hooks)

  hooks.beforeEach(function () {
    this.owner.register('service:demo-location', TestLocation)
  })

  // At 716px, the zoom was on top of the tools, and the notes were below both bars.
  for (const width of [540, 716, 900])
    test(`at ${width}px, no bar of the whiteboard covers the other bar or a node`, async function (assert) {
      await open('/storage/demo')
      const pane = document.querySelector<HTMLElement>('.demo-versions-pane')!
      pane.style.width = `${width}px`
      const box = (selector: string) => pane.querySelector(selector)!.getBoundingClientRect()
      const apart = (a: DOMRect, b: DOMRect) =>
        a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top
      await click('.demo-versions-pane .wbd-fit')
      const clear = () =>
        [...pane.querySelectorAll('.spline-node')].every(node =>
          ['.wbd-tools', '.wbd-zoom'].every(bar => apart(node.getBoundingClientRect(), box(bar))),
        )
      await waitUntil(clear, { timeout: 2000 }).catch(() => {})
      assert.true(apart(box('.wbd-tools'), box('.wbd-zoom')), 'the tools and the zoom are apart')
      assert.true(clear(), 'each node is clear of the two bars')
      const board = pane.querySelector('.wbd')!
      assert.true(
        board.getBoundingClientRect().bottom <= board.parentElement!.getBoundingClientRect().bottom,
        'the window does not cut off the board',
      )
      assert.true(
        apart(box('.spline-group-toggle'), box('.spline-node-sticky')),
        'no note covers the button of the section',
      )
    })

  test('the demo saves the sample as version 1', async function () {
    await open('/storage/demo')
    await versions().status.should.equal('Saved: version 1')
    await versions().details.should.deep.equal(['The sample: 10 items'])
    await whiteboard().nodes.should.contain('Plan')
    await AppWindowHarness.at(ember(), testId('demo-app-window')).app.should.equal('Whiteboard')
    await a11yAudit()
  })

  test('a change is not saved until "Save version", and each save is a new version', async function () {
    await open('/storage/demo')
    await versions().addNote()
    await whiteboard().nodes.should.contain(NEW_NOTE)
    await versions().status.should.equal('Not saved')
    await versions().save()
    await versions().versions.should.deep.equal(['Version 2', 'Version 1'])
    await versions().details.should.deep.equal(['11 items', 'The sample: 10 items'])
    await versions().status.should.equal('Saved: version 2')
  })

  test('a restore loads the old version and saves it as the newest version', async function () {
    await open('/storage/demo')
    await versions().addNote()
    await versions().save()
    await versions().restore(1)
    await versions().versions.should.deep.equal(['Version 3', 'Version 2', 'Version 1'])
    await versions().details.should.deep.equal([
      'Restored from version 1: 10 items',
      '11 items',
      'The sample: 10 items',
    ])
    await whiteboard().nodes.should.not.contain(NEW_NOTE)
    await whiteboard().nodes.should.contain('Plan')
    await versions().status.should.equal('Saved: version 3')
  })

  test('the newest version has no "Restore"', async function () {
    await open('/storage/demo')
    await InlayHarness.at(ember(), role('button', { name: 'Restore version 1' })).should.be.absent()
  })

  test('guide/#demo=versions shows the demo with no guide chrome', async function () {
    this.owner.lookup('service:demo-location').setHash('#demo=versions')
    await open('/')
    await InlayHarness.at(ember(), role('navigation', { name: 'Guide' })).should.be.absent()
  })
})
