// The samples of storage/drive.md. Each region is a code block of that page, and
// tests/unit/samples-test.ts checks that the page shows the code that runs here.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { ember } from '@harnessed-ts/ember'
import { Drive } from '@inlay-ts/ember'
import type { DriveDocument } from '@inlay-ts/ember'
import { createStorage, driveOf, MemoryTarget } from '@inlay-ts/storage'
import { DriveHarness } from '@inlay-ts/test-support'

module('Guide | drive', function (hooks) {
  setupRenderingTest(hooks)

  test('a person makes a folder and a whiteboard, and opens the whiteboard', async function (assert) {
    const opened: string[] = []
    const openRoom = (document: DriveDocument) => opened.push(document.name)
    // #region drive
    const engine = yjsEngine()
    const states = new Map<string, Uint8Array>()
    const drive = driveOf(createStorage(new MemoryTarget()), 'acme', {
      open: async id => {
        const handle = engine.create()
        const state = states.get(id)
        if (state) handle.applyUpdate(state)
        return handle
      },
      start: async (id, update) => void states.set(id, update),
      delete: async id => void states.delete(id),
    })
    // #endregion
    const kinds = ['whiteboard', 'board', 'sheet'] as const
    // #region render
    await render(
      <template><Drive @drive={{drive}} @kinds={{kinds}} @onOpen={{openRoom}} /></template>,
    )
    // #endregion
    // #region harness
    const page = new DriveHarness(ember())
    await page.newFolder('Offsite')
    await page.open('Offsite')
    await page.newDocument('Whiteboard', 'Ideas')
    await page.names.should.deep.equal(['Ideas'])
    await page.path.should.deep.equal(['All documents', 'Offsite'])
    // #endregion
    assert.deepEqual(opened, ['Ideas'])
  })
})
