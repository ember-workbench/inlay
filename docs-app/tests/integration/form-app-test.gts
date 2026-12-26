// The Form app on two documents with no link: each person writes offline, and `sync` merges the
// two documents after the step, as when two people write at the same time.
import { module, test } from 'qunit'
import { render, settled } from '@ember/test-helpers'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { pipeAwareness, sync } from '@inlay-ts/conformance'
import { createDoc, openDoc } from '@inlay-ts/core'
import { FormAppHarness, InlayHarness } from '@inlay-ts/test-support'
import { setupRenderingTest } from 'docs-app/tests/helpers'
import { FormPane, seedForm } from '../../app/components/demo/simple.gts'

const appOf = (name: string) =>
  FormAppHarness.at(ember(), role('group', { name: `Form app of ${name}` }))
const BOTH = ['Ana', 'Ben']

/** A form from before the questions: two answers, and no question. */
const seedOld = (handle: DocHandle) => {
  createDoc(handle, 'form')
  openDoc(handle, 'form').set('title', 'Team lunch')
  openDoc(handle, 'form').set('place', 'Noodle House')
}

/** Two panes of one form. The people see each other, and the function merges the documents. */
async function renderOffline(seed: (handle: DocHandle) => void = seedForm) {
  const engine = yjsEngine()
  const ana = engine.create()
  seed(ana)
  const ben = engine.load(ana.snapshot())
  ana.awareness.setLocalStateField('user', { id: 'ana', name: 'Ana Ferreira', color: '#8f5f14' })
  ben.awareness.setLocalStateField('user', { id: 'ben', name: 'Ben Okafor', color: '#35704d' })
  pipeAwareness(ana.awareness, ben.awareness)
  await render(
    <template>
      <FormPane @handle={{ana}} @name='Ana' />
      <FormPane @handle={{ben}} @name='Ben' />
    </template>,
  )
  return async () => {
    sync(ana, ben)
    await settled()
  }
}

module('Integration | the Form app', function (hooks) {
  setupRenderingTest(hooks)

  test('a form from before the questions opens with its two answers', async function () {
    const merge = await renderOffline(seedOld)
    await appOf('Ana').questions.should.deep.equal(['Title', 'Place'])
    await appOf('Ana').value('Place').should.equal('Noodle House')
    await appOf('Ana').status.should.contain('2 of 2 answered.')
    // Ana adds a question while Ben changes an answer.
    await appOf('Ana').mode('Edit questions')
    await appOf('Ana').press('Add a question')
    await appOf('Ana').write(3, 'Which day?')
    await appOf('Ben').fill('Place', 'The canteen')
    await merge()
    await appOf('Ana').mode('Fill in')
    for (const name of BOTH) {
      await appOf(name).questions.should.deep.equal(['Title', 'Place', 'Which day?'])
      await appOf(name).value('Place').should.equal('The canteen')
      await appOf(name).status.should.contain('2 of 3 answered.')
    }
  })

  test('each answer saves as the person types, and the line below the title counts them', async function () {
    const merge = await renderOffline()
    await appOf('Ana').status.should.equal(
      'Everyone fills in one form together. Answers save as you type. 1 of 4 answered.',
    )
    await appOf('Ana').choose('Thursday')
    await appOf('Ben').fill('How many people?', '12')
    await merge()
    for (const name of BOTH) {
      await appOf(name).isChosen('Thursday').should.equal(true)
      await appOf(name).value('How many people?').should.equal('12')
      await appOf(name).status.should.contain('3 of 4 answered.')
    }
    await appOf('Ana').fill('How many people?', '')
    await appOf('Ana').status.should.contain('2 of 4 answered.')
  })

  test('two people edit the questions at the same time, and each change stays', async function () {
    const merge = await renderOffline()
    for (const name of BOTH) await appOf(name).mode('Edit questions')
    await appOf('Ana').write(1, 'Which place?')
    await appOf('Ana').press('Move question 4 up')
    await appOf('Ben').press('Add an option')
    await appOf('Ben').setType(4, 'short')
    await merge()
    for (const name of BOTH) {
      await appOf(name).mode('Fill in')
      await appOf(name).questions.should.deep.equal([
        'Which place? Required',
        'Which day? Required Tuesday Thursday Friday Option 4',
        'Is there food that you cannot eat?',
        'How many people?',
      ])
    }
  })

  test('the undo of Ana gives a deleted question back with the answer of Ben, and keeps the work of Ben', async function () {
    const merge = await renderOffline()
    for (const name of BOTH) await appOf(name).mode('Edit questions')
    await appOf('Ana').press('Delete question 1')
    await appOf('Ben').write(3, 'How many of us?')
    await merge()
    await appOf('Ben').mode('Fill in')
    await appOf('Ben').questions.should.deep.equal([
      'Which day? Required Tuesday Thursday Friday',
      'How many of us?',
      'Is there food that you cannot eat?',
    ])
    await InlayHarness.at(ember(), role('group', { name: 'Deleted' })).text.should.contain(
      '“Where do we eat?” is deleted',
    )
    await appOf('Ana').press('Undo')
    await merge()
    await appOf('Ben').value('Where do we eat?').should.equal('Noodle House')
    await appOf('Ben').questions.should.contain('How many of us?')
  })

  test('a question that goes away under the focus of a person takes the person out of it', async function (assert) {
    const merge = await renderOffline()
    const form = document.querySelector('[aria-label="Form app of Ben"]')
    const input = form?.querySelector<HTMLInputElement>('input[type="text"], input:not([type])')
    if (!form || !input) throw new Error('The form of Ben has no text field.')
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    await settled()
    await appOf('Ana').people.should.deep.equal(['Ben'])
    // A browser sends "focusout" when a field with the focus leaves the page, thus in the render.
    // A page of the tests does not always have the focus, so the test sends the event at that time.
    for (let one = input.parentElement; one && form.contains(one); one = one.parentElement) {
      const parent = one
      parent.removeChild = <T extends Node>(child: T): T => {
        if (child.contains(input))
          input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
        return Node.prototype.removeChild.call(parent, child) as T
      }
    }
    await appOf('Ana').mode('Edit questions')
    await appOf('Ana').press('Delete question 1')
    await merge()
    assert.false(input.isConnected, 'the question is gone')
    await appOf('Ana').mode('Fill in')
    await appOf('Ana').people.should.deep.equal([])
  })

  test('a person in a question shows with the first name in the form of the other person', async function () {
    await renderOffline()
    await appOf('Ben').people.should.deep.equal([])
    await appOf('Ana').fill('Where do we eat?', 'The canteen')
    await appOf('Ben').people.should.deep.equal(['Ana'])
  })

  test('a new form starts with no questions, and its writer starts in the first one', async function () {
    const merge = await renderOffline(handle => void createDoc(handle, 'form'))
    const empty = InlayHarness.at(ember(), testId('doc-empty'), [
      role('group', { name: 'Form app of Ana' }),
    ])
    await empty.text.should.contain('No questions yet')
    await appOf('Ana').press('Add a question')
    await appOf('Ana').write(1, 'Who runs it?')
    await appOf('Ana').setType(1, 'choice')
    await merge()
    await appOf('Ben').mode('Fill in')
    await appOf('Ben').questions.should.deep.equal(['Who runs it? Option 1 Option 2'])
  })
})
