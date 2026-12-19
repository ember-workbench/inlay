import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { InlayHarness, MeetingHeaderHarness, MeetingSetupHarness } from '@inlay-ts/test-support'
import { MeetingSetupDemo } from 'docs-app/components/demo/meeting-setup'

module('Integration | the meeting setup demo', function (hooks) {
  setupRenderingTest(hooks)

  test('the host fills the form, opens the room, and the room shows the meeting', async function () {
    await render(<template><MeetingSetupDemo /></template>)
    const setup = new MeetingSetupHarness(ember())
    await setup.progress.should.equal('Still needed: the name, the time and the agenda')
    await setup.chooseMode('By hand')
    await setup.fillName('Q1 planning')
    await setup.fillDate('2027-01-14')
    await setup.fillStart('10:00')
    await setup.chooseLength('45 minutes')
    await setup.addAgendaItem('Review of Q4 numbers')
    await setup.addDocument('Sheet', 'Q4 numbers')
    await setup.pasteColours('#1e3a5f, #b7791f, #fbf8f3')
    await setup.tokens.should.contain('#1e3a5f')
    await setup.openRoom()
    await setup.state.should.equal('open')
    const room = InlayHarness.at(ember(), testId('meeting-setup-room'))
    await room.text.should.contain('Review of Q4 numbers')
    const header = new MeetingHeaderHarness(ember())
    await header.title.should.equal('Q1 planning')
    await header.when.should.equal('Thursday 14 January · 10:00 to 10:45 AM Eastern')
  })
})
