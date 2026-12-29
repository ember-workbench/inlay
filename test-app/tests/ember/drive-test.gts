import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { find, render, waitUntil } from '@ember/test-helpers'
import { tracked } from '@glimmer/tracking'
import { testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { Drive } from '@inlay-ts/ember'
import type { DriveDocument, DriveEntry, DriveTexts } from '@inlay-ts/ember'
import { DriveHarness, InlayHarness } from '@inlay-ts/test-support'
import { KINDS, MemoryDrive, sampleDrive } from '../../app/stories/ember/drive-fake.ts'
import { a11yAuditChecked } from '../helpers/a11y-audit-checked.ts'

class Host {
  @tracked opened = ''
  open = (entry: DriveDocument) => (this.opened = entry.id)
}

/** Waits for a request that the test ends by hand: `settled()` does not know it. */
const until = (shows: (text: string) => boolean) =>
  waitUntil(() => shows(find('[data-test-inlay-drive]')?.textContent ?? ''))

const opened = () => InlayHarness.at(ember(), testId('opened')).text

module('Ember | <Inlay::Drive>', function (hooks) {
  setupRenderingTest(hooks)

  async function show(
    drive: MemoryDrive = sampleDrive(),
    options: { readOnly?: boolean; texts?: Partial<DriveTexts> } = {},
  ) {
    const host = new Host()
    await render(
      <template>
        <Drive
          @drive={{drive}}
          @kinds={{KINDS}}
          @onOpen={{host.open}}
          @readOnly={{options.readOnly}}
          @texts={{options.texts}}
          @locale="en-US"
          @timeZone="UTC"
        />
        <output data-test-opened>{{host.opened}}</output>
      </template>,
    )
    const page = new DriveHarness(ember())
    await page.state.should.equal('ready')
    return page
  }

  test('shows the folders first, then the documents that are in no folder', async function () {
    const page = await show()
    await page.names.should.deep.equal(['Offsite', 'Budget', 'The plan 会议'])
    await page.details('Budget').should.equal('Sheet Jan 13, 2027, 3:30 PM')
    await page.details('Offsite').should.equal('Folder')
    await a11yAuditChecked()
  })

  test('opens a document, and goes into a folder and back', async function () {
    const page = await show()
    await page.open('Budget')
    await opened().should.equal('budget')
    await page.open('Offsite')
    await page.names.should.deep.equal(['Day two', 'Ideas'])
    await page.path.should.deep.equal(['All documents', 'Offsite'])
    await page.open('Day two')
    await page.path.should.deep.equal(['All documents', 'Offsite', 'Day two'])
    await page.message.should.equal('Nothing is here yet.')
    await page.goTo('Offsite')
    await page.names.should.deep.equal(['Day two', 'Ideas'])
    await page.goTo('All documents')
    await page.names.should.deep.equal(['Offsite', 'Budget', 'The plan 会议'])
  })

  test('makes a document in the folder, and opens it', async function () {
    const page = await show()
    await page.open('Offsite')
    await page.newDocument('Whiteboard', 'Sketches')
    await opened().should.equal('new-1')
    await page.names.should.deep.equal(['Day two', 'Ideas', 'Sketches'])
  })

  test('makes a folder in the folder', async function () {
    const page = await show()
    await page.open('Offsite')
    await page.newFolder('Day one')
    await page.names.should.deep.equal(['Day one', 'Day two', 'Ideas'])
  })

  test('renames an entry, and keeps the form with a reason when the name is blank', async function () {
    const page = await show()
    await page.rename('Budget', '  ')
    await page.problem.should.equal('Give a name.')
    await page.typeName('Budget 2027')
    await page.names.should.deep.equal(['Offsite', 'Budget 2027', 'The plan 会议'])
    await page.problem.should.equal(null)
  })

  test('moves an entry to the trash and back', async function () {
    const page = await show()
    await page.choose('Budget', 'Move to trash')
    await page.names.should.deep.equal(['Offsite', 'The plan 会议'])
    await page.showTrash()
    await page.names.should.deep.equal(['Budget'])
    await page.choose('Budget', 'Restore')
    await page.message.should.equal('The trash is empty.')
    await page.goTo('All documents')
    await page.names.should.deep.equal(['Offsite', 'Budget', 'The plan 会议'])
  })

  test('deletes an entry only after the person says yes', async function () {
    const page = await show()
    await page.choose('Budget', 'Move to trash')
    await page.showTrash()
    await page.choose('Budget', 'Delete forever')
    await page.question.should.contain('Delete “Budget” forever?')
    await page.answer('Cancel')
    await page.focused.should.equal('Actions for Budget')
    await page.names.should.deep.equal(['Budget'])
    await page.choose('Budget', 'Delete forever')
    await page.answer('Delete forever')
    await page.message.should.equal('The trash is empty.')
  })

  test('gives the focus back when a form closes, and to the place when a row goes', async function () {
    const page = await show()
    await page.choose('Budget', 'Rename')
    await page.cancelForm()
    await page.focused.should.equal('Actions for Budget')
    await page.choose('Budget', 'Move to trash')
    await page.focused.should.equal('All documents')
  })

  test('keeps the form open until the save ends', async function () {
    const drive = sampleDrive()
    const page = await show(drive)
    let end: () => void = () => undefined
    const { newFolder } = drive
    drive.newFolder = async (name, parent) => {
      await new Promise<void>(resolve => (end = resolve))
      return newFolder(name, parent)
    }
    await page.newFolder('Later')
    await page.cancelForm()
    await page.hasForm.should.be.true()
    end()
    await until(text => text.includes('Later') && !find('[data-test-inlay-drive-form]'))
    await page.hasForm.should.be.false()
    await page.names.should.deep.equal(['Later', 'Offsite', 'Budget', 'The plan 会议'])
  })

  test('leaves the focus where the person is when a slow change ends', async function () {
    const drive = sampleDrive()
    const page = await show(drive)
    let end: () => void = () => undefined
    const { remove } = drive
    drive.remove = async id => {
      await new Promise<void>(resolve => (end = resolve))
      return remove(id)
    }
    await page.choose('Budget', 'Move to trash')
    await page.focus('Offsite')
    end()
    await until(text => !text.includes('Budget'))
    await page.names.should.deep.equal(['Offsite', 'The plan 会议'])
    await page.focused.should.equal('Offsite')
  })

  test('does a change of an entry one time', async function (assert) {
    const drive = sampleDrive()
    const page = await show(drive)
    const { remove } = drive
    let end: () => void = () => undefined
    let calls = 0
    drive.remove = async id => {
      calls++
      await new Promise<void>(resolve => (end = resolve))
      return remove(id)
    }
    await page.choose('Budget', 'Move to trash')
    await page.choose('Budget', 'Move to trash')
    end()
    await until(text => !text.includes('Budget'))
    await page.names.should.deep.equal(['Offsite', 'The plan 会议'])
    assert.strictEqual(calls, 1)
  })

  test('does each change on the drive of its list', async function () {
    const [first, second] = [sampleDrive(), new MemoryDrive()]
    class Teams {
      @tracked drive = first
    }
    const teams = new Teams()
    const open = () => undefined
    await render(
      <template><Drive @drive={{teams.drive}} @kinds={{KINDS}} @onOpen={{open}} /></template>,
    )
    const page = new DriveHarness(ember())
    await page.state.should.equal('ready')
    teams.drive = second
    await page.choose('Budget', 'Move to trash')
    await page.problem.should.equal(null)
    await page.names.should.deep.equal(['Offsite', 'The plan 会议'])
  })

  test('has no control that changes a file for a reader', async function () {
    const page = await show(sampleDrive(), { readOnly: true })
    await page.canChange.should.be.false()
    await page.open('Budget')
    await opened().should.equal('budget')
  })

  test('says when the files do not load, and tries again', async function () {
    const drive = sampleDrive()
    drive.failNext = 'network'
    const host = new Host()
    await render(
      <template><Drive @drive={{drive}} @kinds={{KINDS}} @onOpen={{host.open}} /></template>,
    )
    const page = new DriveHarness(ember())
    await page.state.should.equal('failed')
    await page.message.should.equal('The files do not load.')
    await page.retry()
    await page.focused.should.equal('All documents')
    await page.names.should.deep.equal(['Offsite', 'Budget', 'The plan 会议'])
  })

  test('keeps the list when a change fails, and says so', async function () {
    const drive = sampleDrive()
    const page = await show(drive)
    drive.failNext = 'refused'
    await page.choose('Budget', 'Move to trash')
    await page.problem.should.equal('The change is not saved. Try again.')
    await page.names.should.deep.equal(['Offsite', 'Budget', 'The plan 会议'])
  })

  test('shows the newest place when an older answer comes late', async function () {
    const drive = sampleDrive()
    const page = await show(drive)
    let late: (entries: DriveEntry[]) => void = () => undefined
    const list = drive.list
    drive.list = (folder = null) =>
      folder === 'offsite' ? new Promise(resolve => (late = resolve)) : list(folder)
    await page.open('Offsite')
    await page.showTrash()
    await page.message.should.equal('The trash is empty.')
    late([{ id: 'x', name: 'Late', type: 'folder', parent: 'offsite' }])
    await page.names.should.deep.equal([])
    await page.message.should.equal('The trash is empty.')
  })

  test('takes the texts of the host', async function () {
    const page = await show(new MemoryDrive(), { texts: { empty: 'Noch leer.' } })
    await page.message.should.equal('Noch leer.')
  })
})
