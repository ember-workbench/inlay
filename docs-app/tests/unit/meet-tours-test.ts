// Each walkthrough of the design (docs-app/machines/meet-page/tours.ts) runs as a check of the
// machine: each step sends its event, and the machine must be in the states and emit the work
// that the step names.
import { module, test } from 'qunit'
import { MeetMachine } from '../../machines/meet-page/machine.ts'
import { TOURS } from '../../machines/meet-page/tours.ts'

/** The work that the machine can emit. */
const WORK = [
  'makeRoom',
  'askDevices',
  'openMeeting',
  'joinCall',
  'leaveCall',
  'setMicrophone',
  'setCamera',
  'askScreen',
  'stopScreen',
  'saveMode',
  'sendReaction',
  'saveScheme',
  'applyQuality',
  'flipHand',
  'createDocument',
  'loadDocument',
  'writeLink',
  'createCode',
  'writePresentation',
  'clearPresentation',
  'openStageDocument',
  'restoreView',
  'resolveMuteRequest',
] as const

module('Unit | MeetMachine | the walkthroughs of the design', function () {
  test('the design has a walkthrough for each part of the presentation', function (assert) {
    const names = TOURS.map(({ name }) => name)
    for (const name of [
      'A person presents a document, opens a second tab, and stops',
      'A different person presents: the stage, and the view of before',
      'Take over the presentation',
      'The end of a presentation: the presenter leaves, and a screen share',
    ])
      assert.true(names.includes(name), name)
  })

  for (const tour of TOURS)
    test(tour.name, function (assert) {
      const m = new MeetMachine()
      const emitted: string[] = []
      for (const work of WORK) m.on(m[work], () => emitted.push(work))
      const regions = m as unknown as Record<string, { value: string } | undefined>
      for (const [index, step] of tour.steps.entries()) {
        const at = `step ${index + 1} (${step.send ?? 'no event'}): ${step.say}`
        emitted.length = 0
        // A step that says nothing about the states must be an event that the machine takes now.
        const taken =
          step.send === undefined ||
          (m.can as unknown as Record<string, boolean>)[step.send] === true
        if (step.send !== undefined) m.send(step.send, ...(step.args ?? []))
        for (const [region, value] of Object.entries(step.expect ?? {}))
          assert.strictEqual(regions[region]?.value, value, `${at} [${region}]`)
        if (step.emits) assert.deepEqual(emitted, step.emits, `${at} [the work]`)
        if (!step.expect && !step.emits) assert.true(taken, `${at} [the machine takes the event]`)
      }
    })
})
