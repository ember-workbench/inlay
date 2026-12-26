// The samples of kinds/poll.md. Each region is a code block of that page, and
// tests/unit/samples-test.ts checks that the page shows the code that runs here.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render, settled } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { MemoryAwareness, MemoryMap, Poll } from '@inlay-ts/core'
import type { RecordMap } from '@inlay-ts/core'
import { Poll as PollView } from '@inlay-ts/ember'
import { PollHarness } from '@inlay-ts/test-support'

/** A document in memory with the maps of a Dovetail `DocHandle`. */
function memoryDoc() {
  const maps = new Map<string, RecordMap>()
  return {
    map(name: string): RecordMap {
      const map = maps.get(name) ?? new MemoryMap()
      maps.set(name, map)
      return map
    },
  }
}

module('Guide | poll', function (hooks) {
  setupRenderingTest(hooks)

  test('a poll with one vote for each user', async function () {
    const handle = memoryDoc()
    // #region setup
    const poll = new Poll(handle)
    poll.setup('Which day for lunch?', [
      { id: 'tue', label: 'Tuesday' },
      { id: 'thu', label: 'Thursday' },
    ])
    // #endregion
    // #region vote
    poll.vote('ana', 'tue')
    poll.vote('ana', 'thu')
    poll.tally() // { tue: 0, thu: 1 }
    // #endregion
    // #region render
    await render(<template><PollView @poll={{poll}} @user='ana' /></template>)
    // #endregion
    // #region harness
    const view = new PollHarness(ember())
    await view.choose('Tuesday')
    await view.tally.should.deep.equal(['Tuesday: 1 vote', 'Thursday: 0 votes'])
    // #endregion
  })

  test('a person writes the poll in the page', async function () {
    const poll = new Poll(memoryDoc())
    const awareness = new MemoryAwareness({ id: 'ana', name: 'Ana Lima', color: '#fbbf24' })
    // #region people
    await render(
      <template><PollView @poll={{poll}} @user='ana' @awareness={{awareness}} /></template>,
    )
    // #endregion
    // #region write
    const view = new PollHarness(ember())
    await view.press('Write a question')
    await view.writeQuestion('Which room?')
    await view.writeOption(1, 'Room 1')
    await view.writeOption(2, 'Room 2')
    await view.press('Start the poll')
    await view.turnout.should.equal('0 of 1 voted')
    // #endregion
    // #region relabel
    poll.setup('Which day?', [{ id: 'tue', label: 'Tusday' }], undefined, {
      creator: { id: 'ana', name: 'Ana Lima' },
      hideResults: true,
    })
    poll.vote('ana', 'tue')
    poll.relabel({ tue: 'Tuesday' }) // the vote stays
    // #endregion
    await settled()
    await view.vote.should.equal('Tuesday')
  })
})
