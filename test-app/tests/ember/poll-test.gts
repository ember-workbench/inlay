import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render, settled } from '@ember/test-helpers'
import { tracked } from '@glimmer/tracking'
import { testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { Poll as PollView, PollDraft } from '@inlay-ts/ember'
import { MemoryAwareness, MemoryMap, Poll } from '@inlay-ts/core'
import type { PollSettings, RecordMap } from '@inlay-ts/core'
import { InlayHarness, PollHarness } from '@inlay-ts/test-support'

/** A poll in memory with no question. */
function empty() {
  const maps = new Map<string, RecordMap>()
  return new Poll({
    map: name => {
      const map = maps.get(name) ?? new MemoryMap()
      maps.set(name, map)
      return map
    },
  })
}

/** A poll in memory with the options Tuesday and Thursday. */
function lunch(settings?: PollSettings) {
  const poll = empty()
  poll.setup(
    'Which day for lunch?',
    [
      { id: 'tue', label: 'Tuesday' },
      { id: 'thu', label: 'Thursday' },
    ],
    undefined,
    settings,
  )
  return poll
}

const ANA = { id: 'ana', name: 'Ana Lima' }
const person = (id: string, name: string) => ({ user: { id, name, color: '#93c5fd' } })

/** The awareness of Ana, with Ben and Chi in the document. */
function together() {
  const awareness = new MemoryAwareness({ ...ANA, color: '#fbbf24' })
  awareness.peer('c1', person('ben', 'Ben Okafor'))
  awareness.peer('c2', person('chi', 'Chidi Mensah'))
  return awareness
}

/** Values that a test reads from the page with a harness, for example what a callback got. */
class Log {
  @tracked text = 'nothing'
  write = (value: unknown) => (this.text = JSON.stringify(value))
}
/** What the host page changes. */
class Page {
  @tracked readOnly = true
  @tracked shown = true
}
const logged = () => InlayHarness.at(ember(), testId('log'))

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

  test('a click on the vote of the person takes it back', async function () {
    const poll = lunch()
    await render(<template><PollView @poll={{poll}} @user="ana" /></template>)
    const view = new PollHarness(ember())
    await view.choose('Tuesday')
    await view.vote.should.equal('Tuesday')
    await view.choose('Tuesday')
    await view.vote.should.be.null()
    await view.tally.should.deep.equal(['Tuesday: 0 votes', 'Thursday: 0 votes'])
    await view.choose('Tuesday')
    await view.vote.should.equal('Tuesday')
  })

  test('with hidden results, the votes show after the vote of the person', async function () {
    const poll = lunch({ hideResults: true })
    poll.vote('ben', 'tue')
    await render(<template><PollView @poll={{poll}} @user="ana" /></template>)
    const view = new PollHarness(ember())
    await view.tally.should.deep.equal(['Tuesday', 'Thursday'])
    await view.help.should.equal('Pick one. The results show after you vote.')
    await view.choose('Thursday')
    await view.tally.should.deep.equal(['Tuesday: 1 vote', 'Thursday: 1 vote'])
    await view.help.should.equal('You voted. You can change your vote until the poll closes.')
  })

  test('hidden results show when the poll closes, and to a read-only person', async function () {
    const poll = lunch({ hideResults: true })
    poll.vote('ben', 'tue')
    const page = new Page()
    await render(
      <template><PollView @poll={{poll}} @user="ana" @readOnly={{page.readOnly}} /></template>,
    )
    const view = new PollHarness(ember())
    await view.tally.should.deep.equal(['Tuesday: 1 vote', 'Thursday: 0 votes'])
    page.readOnly = false
    await settled()
    await view.tally.should.deep.equal(['Tuesday', 'Thursday'])
    poll.close()
    await settled()
    await view.tally.should.deep.equal(['Tuesday: 1 vote', 'Thursday: 0 votes'])
  })

  test('a closed poll says who won, also for a tie and with no vote', async function () {
    const poll = lunch()
    poll.vote('ben', 'tue')
    poll.close()
    await render(<template><PollView @poll={{poll}} @user="ana" /></template>)
    const view = new PollHarness(ember())
    await view.result.should.equal('Tuesday wins with 1 of 1 vote.')
    poll.open()
    await settled()
    await view.result.should.be.null()
    poll.vote('chi', 'thu')
    poll.close()
    await settled()
    await view.result.should.equal('Tuesday and Thursday tie with 1 of 2 votes each.')
    poll.open()
    poll.unvote('ben')
    poll.unvote('chi')
    poll.close()
    await settled()
    await view.result.should.equal('Nobody voted.')
  })

  test('only the creator closes and edits the poll, while the creator is here', async function () {
    const poll = lunch({ creator: { id: 'ben', name: 'Ben Okafor' } })
    const awareness = together()
    await render(
      <template><PollView @poll={{poll}} @user="ana" @awareness={{awareness}} /></template>,
    )
    const view = new PollHarness(ember())
    await view.owner.should.equal('Asked by Ben Okafor. Only Ben can close it')
    await view.buttons.should.deep.equal([])
    // Ben leaves: the others can close the poll, and cannot edit it.
    awareness.leave('c1')
    await settled()
    await view.owner.should.equal('Asked by Ben Okafor. Ben is away, so you can close it')
    await view.buttons.should.deep.equal(['Close the poll'])
  })

  test('the creator closes, opens and edits the poll', async function () {
    const poll = lunch({ creator: ANA })
    const awareness = together()
    await render(
      <template><PollView @poll={{poll}} @user="ana" @awareness={{awareness}} /></template>,
    )
    const view = new PollHarness(ember())
    await view.owner.should.equal('You asked this, so you can close it')
    await view.buttons.should.deep.equal(['Edit', 'Close the poll'])
    await view.toggle()
    await view.buttons.should.deep.equal(['Edit', 'Reopen the poll'])
  })

  test('counts the people here and the voters who left', async function () {
    const poll = lunch()
    poll.vote('ana', 'tue')
    poll.vote('gone', 'tue')
    const awareness = together()
    await render(
      <template><PollView @poll={{poll}} @user="ana" @awareness={{awareness}} /></template>,
    )
    const view = new PollHarness(ember())
    await view.turnout.should.equal('2 of 4 voted')
    await view.faces.should.deep.equal([])
  })

  test('with @showVoters, the rows show who voted, and the poll says who it waits for', async function () {
    const poll = lunch()
    poll.vote('ana', 'tue')
    poll.vote('gone', 'tue')
    const awareness = together()
    await render(
      <template>
        <PollView @poll={{poll}} @user="ana" @awareness={{awareness}} @showVoters={{true}} />
      </template>,
    )
    const view = new PollHarness(ember())
    await view.turnout.should.equal('2 of 4 voted, waiting for Ben and Chidi')
    await view.faces.should.deep.equal(['AL', '+1'])
  })

  test('a person writes the first question and starts the poll', async function () {
    const poll = empty()
    const awareness = together()
    await render(
      <template><PollView @poll={{poll}} @user="ana" @awareness={{awareness}} /></template>,
    )
    const view = new PollHarness(ember())
    await view.state.should.equal('empty')
    await view.press('Write a question')
    await view.state.should.equal('writing')
    await view.note.should.equal('Draft · the others see “Ana Lima is writing a poll”')
    await view.draftOptions.should.deep.equal(['', '', ''])
    await view.press('Start the poll')
    await view.problem.should.equal('Write a question and two or more options.')
    await view.writeQuestion('Which room?')
    await view.problem.should.be.null()
    await view.writeOption(1, 'Room 1')
    await view.writeOption(2, ' Room 2 ')
    // Text in the last option adds one more.
    await view.writeOption(3, 'Room 3')
    await view.draftOptions.should.deep.equal(['Room 1', ' Room 2 ', 'Room 3', ''])
    await view.removeOption(1)
    await view.press('Start the poll')
    await view.state.should.equal('open')
    await view.question.should.equal('Which room?')
    await view.tally.should.deep.equal(['Room 2', 'Room 3'])
    await view.owner.should.equal('You asked this, so you can close it')
  })

  test('the draft is not in the document, and Discard drops it', async function () {
    const poll = empty()
    const seen = new Log()
    await render(
      <template>
        <PollView @poll={{poll}} @user="ana" />
        <p data-test-log>{{seen.text}}</p>
      </template>,
    )
    const view = new PollHarness(ember())
    await view.press('Write a question')
    await view.note.should.equal('Draft · only you can see it')
    await view.writeQuestion('Which room?')
    seen.write(poll.state().question)
    await settled()
    await logged().text.should.equal('""')
    await view.press('Discard')
    await view.state.should.equal('empty')
    await view.press('Write a question')
    await view.draftQuestion.should.equal('')
  })

  test('the results show at once when the person turns the hidden results off', async function () {
    const poll = empty()
    await render(<template><PollView @poll={{poll}} @user="ana" /></template>)
    const view = new PollHarness(ember())
    await view.press('Write a question')
    await view.writeQuestion('Which room?')
    await view.writeOption(1, 'A')
    await view.writeOption(2, 'B')
    await view.check('Hide the results until a person votes')
    await view.press('Start the poll')
    await view.tally.should.deep.equal(['A: 0 votes', 'B: 0 votes'])
  })

  test('the others see who writes the poll, and cannot write it at the same time', async function () {
    const poll = empty()
    const awareness = together()
    await render(
      <template><PollView @poll={{poll}} @user="ana" @awareness={{awareness}} /></template>,
    )
    const view = new PollHarness(ember())
    await view.note.should.equal('Other people see “Ana Lima is writing a poll”.')
    awareness.peer('c1', { ...person('ben', 'Ben Okafor'), writing: true })
    await settled()
    await view.note.should.equal('Ben Okafor is writing a poll')
    await view.buttons.should.deep.equal([])
    awareness.leave('c1')
    await settled()
    await view.buttons.should.deep.equal(['Write a question'])
  })

  test('a draft does not replace the poll that a different person started first', async function () {
    const poll = empty()
    const awareness = together()
    await render(
      <template><PollView @poll={{poll}} @user="ana" @awareness={{awareness}} /></template>,
    )
    const view = new PollHarness(ember())
    await view.press('Write a question')
    await view.writeQuestion('Which room?')
    await view.writeOption(1, 'A')
    await view.writeOption(2, 'B')
    poll.setup('Which day?', [{ id: 'x', label: 'X' }], 'remote', {
      creator: { id: 'ben', name: 'Ben Okafor' },
    })
    await settled()
    await view.press('Start the poll')
    await view.problem.should.equal(
      'Ben Okafor started this poll first. Discard your draft to see it.',
    )
    await view.press('Discard')
    await view.question.should.equal('Which day?')
  })

  test('an edit of a poll with votes asks first, and Cancel keeps the votes', async function () {
    const poll = lunch({ creator: ANA })
    poll.vote('ben', 'tue')
    await render(<template><PollView @poll={{poll}} @user="ana" /></template>)
    const view = new PollHarness(ember())
    await view.press('Edit')
    await view.state.should.equal('asking')
    await view.text.should.contain('1 person voted.')
    await view.press('Cancel')
    await view.state.should.equal('open')
    await view.tally.should.deep.equal(['Tuesday: 1 vote', 'Thursday: 0 votes'])
  })

  test('an edit after the question deletes the votes at the start, not before', async function () {
    const poll = lunch({ creator: ANA })
    const seen = new Log()
    poll.vote('ben', 'tue')
    await render(
      <template>
        <PollView @poll={{poll}} @user="ana" />
        <p data-test-log>{{seen.text}}</p>
      </template>,
    )
    const view = new PollHarness(ember())
    await view.press('Edit')
    await view.press('Delete the votes and edit')
    await view.draftQuestion.should.equal('Which day for lunch?')
    await view.draftOptions.should.deep.equal(['Tuesday', 'Thursday', ''])
    seen.write(poll.voteOf('ben'))
    await settled()
    await logged().text.should.equal('"tue"')
    await view.writeQuestion('Which day for dinner?')
    await view.press('Start the poll')
    await view.question.should.equal('Which day for dinner?')
    await view.tally.should.deep.equal(['Tuesday: 0 votes', 'Thursday: 0 votes'])
  })

  test('a vote that comes during an edit is not deleted without a question', async function () {
    const poll = lunch({ creator: ANA })
    await render(<template><PollView @poll={{poll}} @user="ana" /></template>)
    const view = new PollHarness(ember())
    await view.press('Edit')
    await view.state.should.equal('writing')
    poll.vote('ben', 'tue', 'remote')
    await settled()
    await view.writeQuestion('Which day for dinner?')
    await view.press('Start the poll')
    await view.state.should.equal('asking')
    await view.press('Delete the votes and edit')
    await view.draftQuestion.should.equal('Which day for dinner?')
    await view.press('Start the poll')
    await view.question.should.equal('Which day for dinner?')
  })

  test('a late vote for the old question does not count for the new one', async function () {
    const poll = lunch({ creator: ANA })
    await render(<template><PollView @poll={{poll}} @user="ben" /></template>)
    const ben = new PollHarness(ember())
    await render(<template><PollView @poll={{poll}} @user="ana" /></template>)
    const view = new PollHarness(ember())
    await view.press('Edit')
    await view.writeQuestion('Which day for dinner?')
    await view.press('Start the poll')
    // Ben voted before the new poll came to his client.
    poll.votes.set('ben', 'tue', 'remote')
    await settled()
    await view.tally.should.deep.equal(['Tuesday: 0 votes', 'Thursday: 0 votes'])
    await render(<template><PollView @poll={{poll}} @user="ben" /></template>)
    await ben.vote.should.be.null()
    await ben.help.should.equal('Pick one.')
  })

  test('Cancel goes back to the draft when a vote came during the edit', async function () {
    const poll = lunch({ creator: ANA })
    await render(<template><PollView @poll={{poll}} @user="ana" /></template>)
    const view = new PollHarness(ember())
    await view.press('Edit')
    await view.writeQuestion('Which day for dinner?')
    poll.vote('ben', 'tue', 'remote')
    await settled()
    await view.press('Start the poll')
    // The labels of the poll would replace the draft, so that choice is not here.
    await view.buttons.should.deep.equal(['Delete the votes and edit', 'Cancel'])
    await view.text.should.not.contain('label edits keep the votes')
    await view.press('Cancel')
    await view.state.should.equal('writing')
    await view.draftQuestion.should.equal('Which day for dinner?')
    await view.press('Start the poll')
    await view.state.should.equal('asking')
  })

  test('labels do not go in a poll that a different person edited first', async function () {
    const poll = lunch()
    poll.vote('ben', 'tue')
    await render(<template><PollView @poll={{poll}} @user="ana" /></template>)
    const view = new PollHarness(ember())
    await view.press('Edit')
    await view.press('Edit the labels only')
    poll.setup('Which day for dinner?', [{ id: 'tue', label: 'Late Tuesday' }], 'remote', {
      creator: { id: 'ben', name: 'Ben Okafor' },
    })
    await settled()
    await view.writeOption(1, 'Tues')
    await view.press('Save the labels')
    await view.problem.should.equal('Ben Okafor edited this poll. Cancel to see it.')
    await view.press('Cancel')
    await view.tally.should.deep.equal(['Late Tuesday: 0 votes'])
  })

  test('the creator changes the labels only, and the votes stay', async function () {
    const poll = lunch({ creator: ANA })
    poll.vote('ben', 'tue')
    await render(<template><PollView @poll={{poll}} @user="ana" /></template>)
    const view = new PollHarness(ember())
    await view.press('Edit')
    await view.press('Edit the labels only')
    await view.state.should.equal('relabelling')
    await view.draftOptions.should.deep.equal(['Tuesday', 'Thursday'])
    await view.writeOption(1, '')
    await view.press('Save the labels')
    await view.problem.should.equal('Each option needs a label.')
    await view.writeOption(1, 'Tuesday 5 January')
    await view.press('Save the labels')
    await view.state.should.equal('open')
    await view.tally.should.deep.equal(['Tuesday 5 January: 1 vote', 'Thursday: 0 votes'])
  })

  test('a draft of the host page stays when the poll goes and comes back', async function () {
    const poll = empty()
    const draft = new PollDraft({ writing: true })
    const page = new Page()
    const awareness = together()
    const seen = new Log()
    awareness.onChange(() => seen.write(awareness.getStates().get('local')?.['writing']))
    await render(
      <template>
        <p data-test-log>{{seen.text}}</p>
        {{#if page.shown}}
          <PollView @poll={{poll}} @user="ana" @awareness={{awareness}} @draft={{draft}} />
        {{/if}}
      </template>,
    )
    const view = new PollHarness(ember())
    await view.state.should.equal('writing')
    await logged().text.should.equal('true')
    await view.writeQuestion('Which room?')
    page.shown = false
    await settled()
    await logged().text.should.equal('null')
    page.shown = true
    await settled()
    await view.draftQuestion.should.equal('Which room?')
  })

  test('with @onAnnounce, the form asks if the host tells the others, and tells it once', async function () {
    const poll = empty()
    const seen = new Log()
    await render(
      <template>
        <PollView @poll={{poll}} @user="ana" @onAnnounce={{seen.write}} />
        <p data-test-log>{{seen.text}}</p>
      </template>,
    )
    const view = new PollHarness(ember())
    const write = async (question: string) => {
      await view.writeQuestion(question)
      await view.writeOption(1, 'A')
      await view.writeOption(2, 'B')
    }
    await view.press('Write a question')
    await write('First?')
    await view.press('Start the poll')
    await logged().text.should.equal('"First?"')
    await view.press('Edit')
    await write('Second?')
    await view.check('Post in Chat when it starts')
    await view.press('Start the poll')
    await logged().text.should.equal('"First?"')
  })
})
