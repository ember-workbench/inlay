import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render, settled } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { Poll as PollView } from '@inlay-ts/ember'
import { MemoryMap, Poll } from '@inlay-ts/core'
import type { RecordMap } from '@inlay-ts/core'
import { PollHarness } from '@inlay-ts/test-support'

/** A poll in memory with the options Tuesday and Thursday. */
function lunch() {
  const maps = new Map<string, RecordMap>()
  const poll = new Poll({
    map: name => {
      const map = maps.get(name) ?? new MemoryMap()
      maps.set(name, map)
      return map
    },
  })
  poll.setup('Which day for lunch?', [
    { id: 'tue', label: 'Tuesday' },
    { id: 'thu', label: 'Thursday' },
  ])
  return poll
}

module('Ember | <Inlay::Poll>', function (hooks) {
  setupRenderingTest(hooks)

  test('a new vote replaces the old one (FR-8)', async function () {
    const poll = lunch()
    await render(<template><PollView @poll={{poll}} @user="ana" /></template>)
    const view = new PollHarness(ember())
    await view.state.should.equal('open')
    await view.question.should.equal('Which day for lunch?')
    await view.tally.should.deep.equal(['Tuesday: 0 votes', 'Thursday: 0 votes'])
    await view.choose('Tuesday')
    await view.tally.should.deep.equal(['Tuesday: 1 vote', 'Thursday: 0 votes'])
    await view.choose('Thursday')
    await view.tally.should.deep.equal(['Tuesday: 0 votes', 'Thursday: 1 vote'])
    await view.vote.should.equal('Thursday')
  })

  test('shows the votes of other people', async function () {
    const poll = lunch()
    await render(<template><PollView @poll={{poll}} @user="ana" /></template>)
    poll.vote('ben', 'tue', 'remote')
    poll.vote('chi', 'tue', 'remote')
    await settled()
    const view = new PollHarness(ember())
    await view.tally.should.deep.equal(['Tuesday: 2 votes', 'Thursday: 0 votes'])
    await view.vote.should.be.null()
  })

  test('a closed poll refuses new votes', async function () {
    const poll = lunch()
    await render(<template><PollView @poll={{poll}} @user="ana" /></template>)
    const view = new PollHarness(ember())
    await view.toggle()
    await view.state.should.equal('closed')
    await view.canVote.should.be.false()
    await view.toggle()
    await view.state.should.equal('open')
    await view.canVote.should.be.true()
  })

  test('with @readOnly, the poll shows the votes, and a person cannot vote, close or open it', async function () {
    const poll = lunch()
    poll.vote('ben', 'tue', 'remote')
    await render(<template><PollView @poll={{poll}} @user="ana" @readOnly={{true}} /></template>)
    const view = new PollHarness(ember())
    await view.question.should.equal('Which day for lunch?')
    await view.tally.should.deep.equal(['Tuesday: 1 vote', 'Thursday: 0 votes'])
    await view.canVote.should.be.false()
    await view.canToggle.should.be.false()
    await view.vote.should.be.null()
  })
})
